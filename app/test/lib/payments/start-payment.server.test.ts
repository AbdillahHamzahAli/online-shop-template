import { asc, eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { order, payment } from "~/db/schema";
import { createCheckoutPage } from "~/lib/payments/doku.server";
import { startPayment } from "~/lib/payments/start-payment.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

vi.mock("~/lib/payments/doku.server");
const createPage = vi.mocked(createCheckoutPage);

const MINUTE = 60_000;
const config = {
  storeUrl: "https://shop.test",
  doku: { clientId: "client", secretKey: "secret", baseUrl: "https://doku" },
};
let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});
beforeEach(() => {
  let pages = 0;
  createPage.mockImplementation(async () => ({
    url: `https://doku.test/${++pages}`,
    expiresAt: new Date(Date.now() + 60 * MINUTE),
  }));
});
afterEach(() => {
  vi.useRealTimers();
  createPage.mockReset();
});

const start = (orderId: string) => startPayment(db, config, orderId);
const paymentsOf = (orderId: string) =>
  db
    .select()
    .from(payment)
    .where(eq(payment.orderId, orderId))
    .orderBy(asc(payment.createdAt));
/** Only the clock; database drivers need the real timers. */
const setClock = (time: number) =>
  vi.useFakeTimers({ toFake: ["Date"], now: time });

it("creates a page for the total that closes with the order", async () => {
  const { order } = await createTestOrder(db, {
    orderNumber: "TK-2026/001",
    recipientName: "Budi (Kantor)",
    discount: 5000,
    expiresAt: new Date(Date.now() + 90.5 * MINUTE),
  });
  expect(await start(order.id)).toEqual({
    ok: true,
    url: "https://doku.test/1",
  });
  const [saved] = await paymentsOf(order.id);
  expect(saved).toMatchObject({
    status: "pending",
    amount: order.total,
    checkoutUrl: "https://doku.test/1",
    invoiceNumber: expect.stringMatching(/^TK2026001[0-9A-F]{10}$/),
  });
  const [, requestId, body] = createPage.mock.calls[0];
  expect(requestId).toBe(saved.requestId);
  expect(body).toMatchObject({
    order: {
      amount: order.total,
      invoice_number: saved.invoiceNumber,
      callback_url: `https://shop.test/orders/${order.id}`,
      line_items: [{ quantity: 1, price: order.total }],
    },
    payment: { payment_due_date: 90 },
    customer: { name: "Budi Kantor", phone: "6281234567890" },
  });
});

it("keeps the invoice number within 30 characters", async () => {
  const { order } = await createTestOrder(db, {
    orderNumber: "TOKO-ONLINE-2026-12-26-000001",
  });
  await start(order.id);
  const [{ invoiceNumber }] = await paymentsOf(order.id);
  expect(invoiceNumber).toMatch(/^[A-Z0-9]{30}$/);
});

it("reuses the page while it is valid", async () => {
  const { order } = await createTestOrder(db);
  const first = await start(order.id);
  expect(await start(order.id)).toEqual(first);
  expect(createPage).toHaveBeenCalledTimes(1);
});

it("replaces a page that is no longer valid", async () => {
  const { order } = await createTestOrder(db);
  await start(order.id);
  setClock(Date.now() + 61 * MINUTE);
  expect(await start(order.id)).toMatchObject({ url: "https://doku.test/2" });
  expect(await paymentsOf(order.id)).toMatchObject([
    { status: "expired" },
    { status: "pending" },
  ]);
});

it("requests one page for several clicks at once", async () => {
  const { order } = await createTestOrder(db);
  createPage.mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    return {
      url: "https://doku.test/slow",
      expiresAt: new Date(Date.now() + 60 * MINUTE),
    };
  });
  const clicks = [start(order.id), start(order.id), start(order.id)];
  const page = { ok: true, url: "https://doku.test/slow" };
  expect(await Promise.all(clicks)).toEqual([page, page, page]);
  expect(createPage).toHaveBeenCalledTimes(1);
  expect(await paymentsOf(order.id)).toHaveLength(1);
});

it("replaces the payment when the answer gets lost", async () => {
  const { order } = await createTestOrder(db);
  createPage.mockResolvedValueOnce(null);
  // The second click waits for the first request, and then for the second.
  const results = await Promise.all([start(order.id), start(order.id)]);
  const page = { ok: true, url: "https://doku.test/1" };
  expect(results).toEqual([page, page]);
  const payments = await paymentsOf(order.id);
  expect(payments.map(({ status }) => status).sort()).toEqual([
    "cancelled",
    "pending",
  ]);
  // DOKU accepts neither the same Request-Id nor the same invoice again.
  const requestIds = createPage.mock.calls.map(([, requestId]) => requestId);
  expect(new Set(requestIds).size).toBe(2);
  expect(new Set(payments.map((row) => row.invoiceNumber)).size).toBe(2);
});

it("gives up after two requests, and the next click starts again", async () => {
  const { order } = await createTestOrder(db);
  createPage.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
  expect(await start(order.id)).toEqual({ ok: false, reason: "unavailable" });
  expect(createPage).toHaveBeenCalledTimes(2);
  expect(await start(order.id)).toMatchObject({ ok: true });
});

it("takes over from a click that never finished", async () => {
  const { order } = await createTestOrder(db);
  await db.insert(payment).values({
    orderId: order.id,
    invoiceNumber: "ABANDONED",
    requestId: "abandoned",
    amount: order.total,
    createdAt: new Date(Date.now() - 16_000),
  });
  expect(await start(order.id)).toMatchObject({ ok: true });
  expect(await paymentsOf(order.id)).toMatchObject([
    { invoiceNumber: "ABANDONED", status: "cancelled" },
    { status: "pending" },
  ]);
});

it("uses the replacement when its own payment was replaced", async () => {
  const { order } = await createTestOrder(db);
  createPage.mockImplementationOnce(async () => {
    await db
      .update(payment)
      .set({ status: "cancelled" })
      .where(eq(payment.orderId, order.id));
    await db.insert(payment).values({
      orderId: order.id,
      invoiceNumber: "REPLACEMENT",
      requestId: "replacement",
      amount: order.total,
      checkoutUrl: "https://doku.test/replacement",
      expiresAt: new Date(Date.now() + 60 * MINUTE),
    });
    return { url: "https://doku.test/late", expiresAt: new Date() };
  });
  expect(await start(order.id)).toEqual({
    ok: true,
    url: "https://doku.test/replacement",
  });
});

it("refuses orders that cannot be paid", async () => {
  const soon = await createTestOrder(db, {
    expiresAt: new Date(Date.now() + MINUTE / 2),
  });
  expect(await start(soon.order.id)).toEqual({ ok: false, reason: "timeUp" });
  const paid = await createTestOrder(db, { status: "paid" });
  expect(await start(paid.order.id)).toEqual({ ok: false, reason: "closed" });
  expect(await start(crypto.randomUUID())).toEqual({
    ok: false,
    reason: "missing",
  });
  expect(createPage).not.toHaveBeenCalled();
});

it("does not hand out a page when the payment was closed meanwhile", async () => {
  const created = await createTestOrder(db);
  const { id } = created.order;
  createPage.mockImplementationOnce(async () => {
    await db.update(order).set({ status: "cancelled" }).where(eq(order.id, id));
    await db
      .update(payment)
      .set({ status: "expired" })
      .where(eq(payment.orderId, id));
    return { url: "https://doku.test/late", expiresAt: new Date() };
  });
  expect(await start(id)).toEqual({ ok: false, reason: "closed" });
});
