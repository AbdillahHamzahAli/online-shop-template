import { eq } from "drizzle-orm";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { order, payment, paymentNotification } from "~/db/schema";
import { moveOrder } from "~/lib/orders/move-order.server";
import { signRequest } from "~/lib/payments/signature.server";
import type { Config } from "~/lib/server/config.server";
import { configContext, dbContext } from "~/lib/server/context.server";
import { action } from "~/routes/api.doku.notifications";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

const doku = { clientId: "client", secretKey: "secret", baseUrl: "" };
let db: Db;
let count = 0;

beforeAll(async () => {
  db = await createTestDb();
});
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function createPayment(values: Partial<typeof payment.$inferInsert> = {}) {
  const created = await createTestOrder(db);
  const [row] = await db
    .insert(payment)
    .values({
      orderId: created.order.id,
      invoiceNumber: `INV${++count}`,
      requestId: `request-${count}`,
      amount: created.order.total,
      ...values,
    })
    .returning();
  return row;
}

const describePayment = (
  { invoiceNumber, amount }: { invoiceNumber: string; amount: number },
  status = "SUCCESS",
) => ({
  order: { invoice_number: invoiceNumber, amount },
  transaction: { status, new_field: true },
  channel: { id: "VIRTUAL_ACCOUNT_BCA" },
});

type Options = {
  requestId?: string;
  secretKey?: string;
  /** Sent instead of the signed body. */
  tampered?: string;
  config?: Config["doku"];
};

async function send(payload: unknown, options: Options = {}) {
  const {
    requestId = crypto.randomUUID(),
    secretKey = doku.secretKey,
    config = doku,
  } = options;
  const body =
    typeof payload === "string" ? payload : JSON.stringify(payload, null, 1);
  const target = "/api/doku/notifications";
  const timestamp = "2026-12-26T08:45:42Z";
  const signature = await signRequest(secretKey, {
    clientId: doku.clientId,
    requestId,
    timestamp,
    target,
    body: new TextEncoder().encode(body),
  });
  const context = new RouterContextProvider();
  context.set(dbContext, db);
  context.set(configContext, {
    storeUrl: "https://shop.test",
    cookieSecret: "",
    doku: config,
    rajaOngkir: null,
  });
  const response = await action({
    request: new Request(`https://shop.test${target}`, {
      method: "POST",
      headers: {
        "Client-Id": doku.clientId,
        "Request-Id": requestId,
        "Request-Timestamp": timestamp,
        Signature: signature,
      },
      body: options.tampered ?? body,
    }),
    context,
    params: {},
  } as unknown as Parameters<typeof action>[0]);
  return response.status;
}

async function stateOf({ id, orderId }: { id: string; orderId: string }) {
  const [state] = await db
    .select({ payment: payment.status, order: order.status })
    .from(payment)
    .innerJoin(order, eq(order.id, orderId))
    .where(eq(payment.id, id));
  return state;
}
const notificationsOf = (paymentId: string) =>
  db
    .select()
    .from(paymentNotification)
    .where(eq(paymentNotification.paymentId, paymentId));
const open = { payment: "pending", order: "pending_payment" };
const paid = { payment: "paid", order: "paid" };

it("marks the order as paid and stores what DOKU sent", async () => {
  const target = await createPayment();
  const payload = describePayment(target);
  expect(await send(payload)).toBe(200);
  expect(await stateOf(target)).toEqual(paid);
  const [row] = await db
    .select()
    .from(payment)
    .where(eq(payment.id, target.id));
  expect(row).toMatchObject({
    channel: "VIRTUAL_ACCOUNT_BCA",
    paidAt: expect.any(Date),
  });
  expect(await notificationsOf(target.id)).toMatchObject([
    { payload, processedAt: expect.any(Date) },
  ]);
});

it("refuses requests that DOKU did not sign", async () => {
  const target = await createPayment();
  const payload = describePayment(target);
  expect(await send(payload, { secretKey: "wrong" })).toBe(401);
  expect(await send(payload, { requestId: "" })).toBe(401);
  expect(await send({}, { tampered: JSON.stringify(payload) })).toBe(401);
  expect(await send(payload, { config: null })).toBe(503);
  expect(await stateOf(target)).toEqual(open);
  expect(await notificationsOf(target.id)).toEqual([]);
});

it("handles a repeated notification once, also when two come at once", async () => {
  const target = await createPayment();
  const payload = describePayment(target);
  const requestId = crypto.randomUUID();
  const answers = await Promise.all([
    send(payload, { requestId }),
    send(payload, { requestId }),
    // DOKU may also report the same payment under another ID.
    send(payload),
  ]);
  expect(answers).toEqual([200, 200, 200]);
  expect(await send(payload, { requestId })).toBe(200);
  expect(await stateOf(target)).toEqual(paid);
  expect(await notificationsOf(target.id)).toHaveLength(2);
  expect(console.error).not.toHaveBeenCalled();
});

it.each(["FAILED", "PENDING", "EXPIRED", "REFUNDED"])(
  "changes nothing for %s, so the shopper can still pay",
  async (status) => {
    const target = await createPayment();
    expect(await send(describePayment(target, status))).toBe(200);
    expect(await stateOf(target)).toEqual(open);
    expect(await send(describePayment(target))).toBe(200);
    expect(await stateOf(target)).toEqual(paid);
  },
);

it("stores a wrong amount without accepting it", async () => {
  const target = await createPayment();
  const payload = describePayment({ ...target, amount: target.amount - 1 });
  const requestId = crypto.randomUUID();
  expect(await send(payload, { requestId })).toBe(422);
  expect(await send(payload, { requestId })).toBe(422);
  expect(await stateOf(target)).toEqual(open);
  expect(await notificationsOf(target.id)).toMatchObject([
    { processedAt: null },
  ]);
});

it("stores an unknown invoice and asks DOKU to try again", async () => {
  const requestId = crypto.randomUUID();
  const payload = describePayment({ invoiceNumber: "UNKNOWN", amount: 1 });
  expect(await send(payload, { requestId })).toBe(422);
  const [stored] = await db
    .select()
    .from(paymentNotification)
    .where(eq(paymentNotification.requestId, requestId));
  expect(stored).toMatchObject({ paymentId: null, processedAt: null });
});

it("refuses a signed body it cannot read", async () => {
  expect(await send("not json")).toBe(400);
  expect(await send({ order: {} })).toBe(400);
});

it.each(["expired", "cancelled"] as const)(
  "records money for an order that was %s, but leaves the order",
  async (status) => {
    const target = await createPayment({ status });
    await db.transaction((tx) => moveOrder(tx, target.orderId, status));
    expect(await send(describePayment(target))).toBe(200);
    expect(await stateOf(target)).toEqual({ payment: "paid", order: status });
  },
);

