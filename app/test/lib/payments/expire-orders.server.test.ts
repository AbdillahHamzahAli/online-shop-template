import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { order, payment, productVariant } from "~/db/schema";
import { moveOrder } from "~/lib/orders/move-order.server";
import { checkPayment } from "~/lib/payments/doku.server";
import { expireOrders } from "~/lib/payments/expire-orders.server";
import { settlePayment } from "~/lib/payments/settle-payment.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

vi.mock("~/lib/payments/doku.server");
const check = vi.mocked(checkPayment);

const config = {
  doku: { clientId: "client", secretKey: "secret", baseUrl: "https://doku" },
};
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
let db: Db;
let count = 0;

beforeEach(async () => {
  db = await createTestDb();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  check.mockReset();
});

/** An unpaid order whose time ended this long ago, with an open payment. */
async function createDue(minutes: number, { hasPayment = true } = {}) {
  const { order, variant } = await createTestOrder(db, {
    expiresAt: minutesAgo(minutes),
  });
  if (!hasPayment) return { orderId: order.id, variantId: variant.id };
  const [row] = await db
    .insert(payment)
    .values({
      orderId: order.id,
      invoiceNumber: `INV${++count}`,
      requestId: `request-${count}`,
      amount: order.total,
    })
    .returning();
  return { orderId: order.id, variantId: variant.id, payment: row };
}

async function stateOf(due: { orderId: string; variantId: string }) {
  const [state] = await db
    .select({ order: order.status, payment: payment.status })
    .from(order)
    .leftJoin(payment, eq(payment.orderId, order.id))
    .where(eq(order.id, due.orderId));
  const [{ stock }] = await db
    .select({ stock: productVariant.stock })
    .from(productVariant)
    .where(eq(productVariant.id, due.variantId));
  return { ...state, stock };
}
const waiting = { order: "pending_payment", payment: "pending", stock: 8 };
const expired = { order: "expired", payment: "expired", stock: 10 };
const paid = { order: "paid", payment: "paid", stock: 8 };

describe("expireOrders", () => {
  it("expires an order without a payment, even without DOKU keys", async () => {
    const due = await createDue(11, { hasPayment: false });
    await expireOrders(db, { doku: null });
    expect(await stateOf(due)).toEqual({ ...expired, payment: null });
    expect(check).not.toHaveBeenCalled();
  });

  it("waits a little after the time is up", async () => {
    const due = await createDue(9);
    await expireOrders(db, config);
    expect(await stateOf(due)).toEqual(waiting);
    expect(check).not.toHaveBeenCalled();
  });

  it("gives the stock back once when nothing was paid", async () => {
    const due = await createDue(11);
    check.mockResolvedValue({ status: "unpaid" });
    await Promise.all([expireOrders(db, config), expireOrders(db, config)]);
    await expireOrders(db, config);
    expect(await stateOf(due)).toEqual(expired);
  });

  it("settles a payment whose notification never came", async () => {
    const due = await createDue(11);
    const { amount } = due.payment!;
    check.mockResolvedValue({ status: "paid", amount, channel: "QRIS" });
    await expireOrders(db, config);
    expect(await stateOf(due)).toEqual(paid);
  });

  it("tries again later while DOKU cannot be reached", async () => {
    const due = await createDue(11);
    check.mockResolvedValueOnce({ status: "unknown" });
    await expireOrders(db, config);
    expect(await stateOf(due)).toEqual(waiting);
    await expireOrders(db, { doku: null });
    expect(await stateOf(due)).toEqual(waiting);
    check.mockResolvedValueOnce({ status: "unpaid" });
    await expireOrders(db, config);
    expect(await stateOf(due)).toEqual(expired);
  });

  it("does not expire an order that was paid with another amount", async () => {
    const due = await createDue(11);
    check.mockResolvedValue({ status: "paid", amount: 1 });
    await expireOrders(db, config);
    expect(await stateOf(due)).toEqual(waiting);
  });

  it("goes on with the other orders when one fails", async () => {
    const failing = await createDue(30);
    const next = await createDue(20);
    check.mockImplementation(async (_config, invoiceNumber) => {
      if (invoiceNumber === failing.payment!.invoiceNumber) {
        throw new Error("unexpected");
      }
      return { status: "unpaid" };
    });
    await expireOrders(db, config);
    expect(await stateOf(failing)).toEqual(waiting);
    expect(await stateOf(next)).toEqual(expired);
  });

  it("keeps a payment that arrives while DOKU is being asked", async () => {
    const due = await createDue(11);
    const row = due.payment!;
    check.mockImplementation(async () => {
      await db.transaction((tx) => settlePayment(tx, row, { amount: row.amount }));
      return { status: "unpaid" };
    });
    await expireOrders(db, config);
    expect(await stateOf(due)).toEqual(paid);
  });

  it("closes the open payment of a cancelled order", async () => {
    const unpaid = await createDue(11);
    const late = await createDue(11);
    for (const { orderId } of [unpaid, late]) {
      await db.transaction((tx) => moveOrder(tx, orderId, "cancelled"));
    }
    check.mockImplementation(async (_config, invoiceNumber) =>
      invoiceNumber === late.payment!.invoiceNumber
        ? { status: "paid", amount: late.payment!.amount }
        : { status: "unpaid" },
    );
    await expireOrders(db, config);
    const cancelled = { order: "cancelled", stock: 10 };
    expect(await stateOf(unpaid)).toEqual({ ...cancelled, payment: "expired" });
    expect(await stateOf(late)).toEqual({ ...cancelled, payment: "paid" });
  });
});
