import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { payment, product } from "~/db/schema";
import { createAuth } from "~/lib/auth/auth.server";
import { updateVariant } from "~/lib/catalog/variants.server";
import { shipOrder, startProcessing } from "~/lib/orders/manage-orders.server";
import { moveOrder } from "~/lib/orders/move-order.server";
import { expireOrders } from "~/lib/payments/expire-orders.server";
import { createRefund } from "~/lib/payments/refunds.server";
import { settlePayment } from "~/lib/payments/settle-payment.server";
import { runScheduledJobs } from "~/lib/server/scheduled-jobs.server";
import { withTrace } from "~/lib/server/trace.server";
import { transact } from "~/lib/server/transaction.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder, createTestVariant } from "~/test/orders.server";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  for (const level of ["log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});
afterEach(() => vi.restoreAllMocks());

const events = () => vi.mocked(console.log).mock.calls.map(([event]) => event);
const everything = () =>
  JSON.stringify([
    vi.mocked(console.log).mock.calls,
    vi.mocked(console.warn).mock.calls,
    vi.mocked(console.error).mock.calls,
  ]);

async function createPayment(orderId: string, amount: number) {
  const [created] = await db
    .insert(payment)
    .values({
      orderId,
      invoiceNumber: "INVOICE1",
      requestId: crypto.randomUUID(),
      amount,
    })
    .returning();
  return created;
}

it("tells the story of an order without its secret ID or personal data", async () => {
  const { order } = await createTestOrder(db);
  const { orderNumber } = order;
  const paid = await createPayment(order.id, order.total);
  await transact(db, (tx) =>
    settlePayment(tx, paid, { amount: order.total, channel: "QRIS" }),
  );
  await startProcessing(db, order.id);
  await shipOrder(db, order.id, "JP123");

  const moved = { step: "event", message: "The status of an order changed", orderNumber };
  expect(events()).toEqual([
    {
      step: "event",
      message: "A payment was received",
      paymentId: paid.id,
      invoiceNumber: "INVOICE1",
      amount: order.total,
      channel: "QRIS",
    },
    { ...moved, from: "pending_payment", to: "paid" },
    { ...moved, from: "paid", to: "processing" },
    { ...moved, from: "processing", to: "shipped" },
  ]);
  expect(everything()).not.toContain(order.id);
  expect(everything()).not.toMatch(/Budi|buyer@|0812345/);
});

it("does not log what was rolled back or did not change", async () => {
  const { order } = await createTestOrder(db);
  await expect(
    transact(db, async (tx) => {
      await moveOrder(tx, order.id, "paid");
      throw new Error("Rolled back");
    }),
  ).rejects.toThrow("Rolled back");
  // Refused, because it was not paid.
  await startProcessing(db, order.id);
  expect(events()).toEqual([]);
});

it("shows which admin changed a price, and from what", async () => {
  const variant = await createTestVariant(db, { price: 100_000 });
  await withTrace({ type: "admin", id: "admin-1" }, () =>
    updateVariant(db, variant.productId, variant.id, {
      optionNames: [],
      optionValues: [],
      sku: variant.sku,
      price: 120_000,
      compareAtPrice: 150_000,
      weightGrams: variant.weightGrams,
      isActive: true,
    }),
  );
  expect(events()).toEqual([
    {
      step: "event",
      message: "A variant was changed",
      traceId: expect.any(String),
      actor: { type: "admin", id: "admin-1" },
      productId: variant.productId,
      variantId: variant.id,
      sku: variant.sku,
      changes: ["price: 100000 -> 120000", "compareAtPrice: none -> 150000"],
    },
  ]);
  expect(await db.$count(product, eq(product.id, variant.productId))).toBe(1);
});

it("never logs the bank account of a refund", async () => {
  const auth = createAuth({
    db,
    secret: "test-only-secret-that-is-long-enough",
    baseURL: "http://localhost",
  });
  const { user } = await auth.api.signUpEmail({
    body: { name: "Admin", email: "admin@example.test", password: "password" },
  });
  const { order } = await createTestOrder(db, { status: "cancelled" });
  const { id: paymentId } = await createPayment(order.id, order.total);
  await db.update(payment).set({ status: "paid" });

  const result = await createRefund(db, order.id, user.id, {
    paymentId,
    requestId: crypto.randomUUID(),
    amount: 50_000,
    reason: "Broken",
    method: "bank_transfer",
    bankName: "BCA",
    bankAccountNumber: "9988776655",
    bankAccountName: "Budi",
  });
  expect(result).toMatchObject({ ok: true });
  expect(events().at(-1)).toMatchObject({
    message: "A refund was recorded",
    orderNumber: order.orderNumber,
    amount: 50_000,
    method: "bank_transfer",
  });
  expect(everything()).not.toMatch(/9988776655|Budi|admin@example/);
});

it("logs accounts, sign-ins, and failed sign-ins without an email", async () => {
  const auth = createAuth({
    db,
    secret: "test-only-secret-that-is-long-enough",
    baseURL: "http://localhost",
  });
  const email = "admin@example.test";
  const { user } = await auth.api.signUpEmail({
    body: { name: "Admin", email, password: "password" },
  });
  await auth.api.signInEmail({ body: { email, password: "password" } });
  await expect(
    auth.api.signInEmail({ body: { email, password: "wrong-password" } }),
  ).rejects.toThrow();

  expect(events()).toContainEqual({
    step: "event",
    message: "An account was created",
    userId: user.id,
  });
  expect(events()).toContainEqual({
    step: "event",
    message: "Someone signed in",
    userId: user.id,
  });
  expect(console.warn).toHaveBeenCalledWith({
    step: "warning",
    message: "A sign-in failed",
    reason: "INVALID_EMAIL_OR_PASSWORD",
  });
  expect(everything()).not.toContain(email);
});

it("sums up every run of the scheduled jobs", async () => {
  await createTestOrder(db, { expiresAt: new Date("2020-01-01") });
  await createTestOrder(db);
  await runScheduledJobs(db, { doku: null } as never);
  expect(events().at(-1)).toEqual({
    step: "event",
    message: "The scheduled jobs ran",
    due: 1,
    expired: 1,
    paid: 0,
    failed: 0,
    durationMs: expect.any(Number),
  });
  expect(await expireOrders(db, { doku: null })).toMatchObject({ due: 0 });
});
