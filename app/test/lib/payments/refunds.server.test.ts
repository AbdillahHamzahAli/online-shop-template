import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { order, payment, refund, user } from "~/db/schema";
import type { OrderStatus } from "~/lib/orders/status";
import {
  completeRefund,
  createRefund,
  failRefund,
  type RefundInput,
} from "~/lib/payments/refunds.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

const ADMIN = "admin";
const ACCOUNT = "1234567890";
let db: Db;
let count = 0;

beforeAll(async () => {
  db = await createTestDb();
  await db
    .insert(user)
    .values({ id: ADMIN, name: "Admin", email: "admin@example.test" });
});

async function addPayment(
  orderId: string,
  values: Partial<typeof payment.$inferInsert> = {},
) {
  const unique = `REFUND${++count}`;
  const [row] = await db
    .insert(payment)
    .values({
      orderId,
      invoiceNumber: unique,
      requestId: unique,
      status: "paid",
      amount: 220_000,
      paidAt: new Date(),
      ...values,
    })
    .returning();
  return row.id;
}

async function addPaidOrder(status: OrderStatus) {
  const { order } = await createTestOrder(db, { status });
  return { orderId: order.id, paymentId: await addPayment(order.id) };
}

function input(paymentId: string, amount: number): RefundInput {
  return {
    paymentId,
    amount,
    requestId: crypto.randomUUID(),
    reason: "Damaged",
    method: "bank_transfer",
    bankName: "BCA",
    bankAccountNumber: ACCOUNT,
    bankAccountName: "Budi",
  };
}

const create = (orderId: string, refundInput: RefundInput) =>
  createRefund(db, orderId, ADMIN, refundInput);

/** Record a refund and return its ID. */
async function addRefund(orderId: string, paymentId: string, amount: number) {
  const refundInput = input(paymentId, amount);
  expect(await create(orderId, refundInput)).toMatchObject({ ok: true });
  const [row] = await db
    .select({ id: refund.id })
    .from(refund)
    .where(eq(refund.requestId, refundInput.requestId));
  return row.id;
}

async function refundedAmount(paymentId: string) {
  const [row] = await db
    .select({ refundedAmount: payment.refundedAmount })
    .from(payment)
    .where(eq(payment.id, paymentId));
  return row.refundedAmount;
}

async function statusOf(orderId: string) {
  const [row] = await db
    .select({ status: order.status })
    .from(order)
    .where(eq(order.id, orderId));
  return row.status;
}

const refundsOf = (paymentId: string) =>
  db.select().from(refund).where(eq(refund.paymentId, paymentId));

describe("createRefund", () => {
  it("records the refund and reserves its amount", async () => {
    const { orderId, paymentId } = await addPaidOrder("cancelled");
    await addRefund(orderId, paymentId, 50_000);
    expect(await refundedAmount(paymentId)).toBe(50_000);
    expect(await refundsOf(paymentId)).toMatchObject([
      { status: "pending", amount: 50_000, createdBy: ADMIN },
    ]);
    expect(await statusOf(orderId)).toBe("cancelled");
  });

  it("creates one refund when the form is sent twice", async () => {
    const { orderId, paymentId } = await addPaidOrder("cancelled");
    const refundInput = input(paymentId, 50_000);
    const results = await Promise.all([
      create(orderId, refundInput),
      create(orderId, refundInput),
    ]);
    expect(results).toMatchObject([{ ok: true }, { ok: true }]);
    expect(await refundedAmount(paymentId)).toBe(50_000);
    expect(await refundsOf(paymentId)).toHaveLength(1);
    expect(
      await create(orderId, { ...refundInput, amount: 60_000 }),
    ).toMatchObject({ ok: false });
  });

  it("never refunds more than was paid, also with two at once", async () => {
    const { orderId, paymentId } = await addPaidOrder("cancelled");
    const results = await Promise.all([
      create(orderId, input(paymentId, 150_000)),
      create(orderId, input(paymentId, 150_000)),
    ]);
    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(await refundedAmount(paymentId)).toBe(150_000);
    expect(await create(orderId, input(paymentId, 70_001))).toMatchObject({
      fieldErrors: { amount: [expect.stringContaining("70.000")] },
    });
    expect(await create(orderId, input(paymentId, 70_000))).toMatchObject({
      ok: true,
    });
  });

  it.each(["paid", "processing"] as const)(
    "asks to cancel an order that is %s first",
    async (status) => {
      const { orderId, paymentId } = await addPaidOrder(status);
      expect(await create(orderId, input(paymentId, 1000))).toMatchObject({
        ok: false,
        formError: expect.stringContaining("Cancel"),
      });
      expect(await refundedAmount(paymentId)).toBe(0);
    },
  );

  it("refuses a payment that is unpaid or of another order", async () => {
    const { orderId } = await addPaidOrder("cancelled");
    const other = await addPaidOrder("cancelled");
    const unpaid = await addPayment(orderId, { status: "expired" });
    for (const paymentId of [unpaid, other.paymentId]) {
      expect(await create(orderId, input(paymentId, 1000))).toMatchObject({
        ok: false,
      });
      expect(await refundsOf(paymentId)).toEqual([]);
      expect(await refundedAmount(paymentId)).toBe(0);
    }
  });

  it("keeps the account number out of errors", async () => {
    const { orderId, paymentId } = await addPaidOrder("cancelled");
    const error = await createRefund(
      db,
      orderId,
      "unknown-admin",
      input(paymentId, 1000),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    const { message, stack, cause } = error as Error;
    expect(`${message} ${stack}`).not.toContain(ACCOUNT);
    expect(cause).toBeUndefined();
    expect(await refundedAmount(paymentId)).toBe(0);
  });
});

describe("completeRefund", () => {
  it.each(["cancelled", "expired", "shipped", "completed"] as const)(
    "makes an order that was %s refunded only when all money is back",
    async (status) => {
      const { orderId, paymentId } = await addPaidOrder(status);
      const first = await addRefund(orderId, paymentId, 100_000);
      const second = await addRefund(orderId, paymentId, 120_000);
      await completeRefund(db, orderId, first, "REF1");
      expect(await statusOf(orderId)).toBe(status);
      await completeRefund(db, orderId, second, "REF2");
      expect(await statusOf(orderId)).toBe("refunded");
      expect(await refundsOf(paymentId)).toMatchObject([
        { status: "succeeded", completedAt: expect.any(Date) },
        { status: "succeeded", completedAt: expect.any(Date) },
      ]);
    },
  );

  it("waits for every payment of an order that was paid twice", async () => {
    const { orderId, paymentId } = await addPaidOrder("shipped");
    const duplicate = await addPayment(orderId);
    const first = await addRefund(orderId, duplicate, 220_000);
    await completeRefund(db, orderId, first, "REF1");
    expect(await statusOf(orderId)).toBe("shipped");
    const second = await addRefund(orderId, paymentId, 220_000);
    await completeRefund(db, orderId, second, "REF2");
    expect(await statusOf(orderId)).toBe("refunded");
  });

  it("can be repeated, but not with another reference", async () => {
    const { orderId, paymentId } = await addPaidOrder("cancelled");
    const id = await addRefund(orderId, paymentId, 1000);
    const complete = (reference: string) =>
      completeRefund(db, orderId, id, reference);
    expect(await complete("REF1")).toMatchObject({ ok: true });
    expect(await complete("REF1")).toMatchObject({ ok: true });
    expect(await complete("REF2")).toMatchObject({ ok: false });
    expect(await refundsOf(paymentId)).toMatchObject([{ reference: "REF1" }]);
  });
});

describe("failRefund", () => {
  it("releases the amount exactly once", async () => {
    const { orderId, paymentId } = await addPaidOrder("cancelled");
    await addRefund(orderId, paymentId, 20_000);
    const id = await addRefund(orderId, paymentId, 200_000);
    const results = await Promise.all([
      failRefund(db, orderId, id),
      failRefund(db, orderId, id),
    ]);
    expect(results).toMatchObject([{ ok: true }, { ok: true }]);
    expect(await refundedAmount(paymentId)).toBe(20_000);
    expect(await create(orderId, input(paymentId, 200_000))).toMatchObject({
      ok: true,
    });
  });

  it("lets only one of failing and completing win", async () => {
    const { orderId, paymentId } = await addPaidOrder("cancelled");
    const id = await addRefund(orderId, paymentId, 220_000);
    const results = await Promise.all([
      completeRefund(db, orderId, id, "REF1"),
      failRefund(db, orderId, id),
    ]);
    expect(results).toMatchObject([{ ok: true }, { ok: false }]);
    expect(await refundedAmount(paymentId)).toBe(220_000);
    expect(await statusOf(orderId)).toBe("refunded");
  });
});

it("does not touch a refund through another order", async () => {
  const { orderId, paymentId } = await addPaidOrder("cancelled");
  const other = await addPaidOrder("cancelled");
  const id = await addRefund(orderId, paymentId, 1000);
  expect(await completeRefund(db, other.orderId, id, "X")).toMatchObject({
    ok: false,
  });
  expect(await failRefund(db, other.orderId, id)).toMatchObject({ ok: false });
  expect(await refundsOf(paymentId)).toMatchObject([{ status: "pending" }]);
});
