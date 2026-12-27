import { eq } from "drizzle-orm";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { order, payment } from "~/db/schema";
import { checkOrderPayment } from "~/lib/payments/check-payment.server";
import { checkPayment } from "~/lib/payments/doku.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

vi.mock("~/lib/payments/doku.server");
const check = vi.mocked(checkPayment);
const doku = { clientId: "client", secretKey: "secret", baseUrl: "https://doku" };
let db: Db;
let count = 0;

beforeAll(async () => {
  db = await createTestDb();
});
afterEach(() => {
  check.mockReset();
});

async function createWaiting(checkoutUrl: string | null) {
  const { order } = await createTestOrder(db);
  await db.insert(payment).values({
    orderId: order.id,
    invoiceNumber: `INV${++count}`,
    requestId: `request-${count}`,
    amount: order.total,
    checkoutUrl,
  });
  return order;
}

async function statusOf(orderId: string) {
  const [row] = await db
    .select({ status: order.status })
    .from(order)
    .where(eq(order.id, orderId));
  return row.status;
}

it("marks the order as paid when DOKU received the money", async () => {
  const { id, total } = await createWaiting("https://pay.test");
  check.mockResolvedValue({ status: "paid", amount: total });
  await checkOrderPayment(db, doku, id);
  expect(await statusOf(id)).toBe("paid");
  // Nothing is left to ask for.
  await checkOrderPayment(db, doku, id);
  expect(check).toHaveBeenCalledTimes(1);
});

it("leaves the order alone while it is unpaid or the answer is unknown", async () => {
  const { id } = await createWaiting("https://pay.test");
  check.mockResolvedValueOnce({ status: "unpaid" });
  await checkOrderPayment(db, doku, id);
  check.mockResolvedValueOnce({ status: "unknown" });
  await expect(checkOrderPayment(db, doku, id)).rejects.toThrow();
  check.mockResolvedValueOnce({ status: "paid", amount: 1 });
  await expect(checkOrderPayment(db, doku, id)).rejects.toThrow();
  expect(await statusOf(id)).toBe("pending_payment");
});

it("does not ask DOKU before the shopper has a payment page", async () => {
  const { id } = await createWaiting(null);
  await checkOrderPayment(db, doku, id);
  expect(check).not.toHaveBeenCalled();
});
