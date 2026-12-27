import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { order, payment, productVariant } from "~/db/schema";
import {
  cancelOrder,
  completeOrder,
  correctTrackingNumber,
  shipOrder,
  startProcessing,
} from "~/lib/orders/manage-orders.server";
import type { OrderStatus } from "~/lib/orders/status";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});

async function addOrder(status: OrderStatus, trackingNumber?: string) {
  const { order, variant } = await createTestOrder(db, {
    status,
    trackingNumber,
  });
  return { orderId: order.id, variantId: variant.id };
}

async function read(orderId: string) {
  const [row] = await db.select().from(order).where(eq(order.id, orderId));
  return row;
}

async function stockOf(variantId: string) {
  const [row] = await db
    .select({ stock: productVariant.stock })
    .from(productVariant)
    .where(eq(productVariant.id, variantId));
  return row.stock;
}

const succeeded = { ok: true };
const refused = { ok: false, formError: expect.any(String) };

describe("shipping an order", () => {
  it("goes from paid to completed", async () => {
    const { orderId } = await addOrder("paid");
    expect(await startProcessing(db, orderId)).toMatchObject(succeeded);
    expect(await shipOrder(db, orderId, "JNE123")).toMatchObject(succeeded);
    expect(await read(orderId)).toMatchObject({
      status: "shipped",
      trackingNumber: "JNE123",
      shippedAt: expect.any(Date),
    });
    expect(await completeOrder(db, orderId)).toMatchObject(succeeded);
    expect(await read(orderId)).toMatchObject({ status: "completed" });
  });

  it("ships once when the form is sent twice", async () => {
    const { orderId } = await addOrder("paid");
    const results = await Promise.all([
      shipOrder(db, orderId, "JNE123"),
      shipOrder(db, orderId, "JNE123"),
    ]);
    expect(results).toMatchObject([succeeded, succeeded]);
  });

  it("keeps the first number when two admins ship at once", async () => {
    const { orderId } = await addOrder("paid");
    const results = await Promise.all([
      shipOrder(db, orderId, "FIRST"),
      shipOrder(db, orderId, "SECOND"),
    ]);
    expect(results).toMatchObject([succeeded, refused]);
    expect(await read(orderId)).toMatchObject({ trackingNumber: "FIRST" });
  });

  it.each(["pending_payment", "cancelled", "expired"] as const)(
    "refuses to ship an order that is %s",
    async (status) => {
      const { orderId } = await addOrder(status);
      expect(await shipOrder(db, orderId, "JNE123")).toMatchObject(refused);
      expect(await read(orderId)).toMatchObject({
        status,
        trackingNumber: null,
      });
    },
  );

  it("corrects the number only while the parcel is on its way", async () => {
    const shipped = await addOrder("shipped", "WRONG");
    expect(
      await correctTrackingNumber(db, shipped.orderId, "RIGHT"),
    ).toMatchObject(succeeded);
    expect(await read(shipped.orderId)).toMatchObject({
      status: "shipped",
      trackingNumber: "RIGHT",
    });
    const paid = await addOrder("paid");
    expect(await correctTrackingNumber(db, paid.orderId, "X")).toMatchObject(
      refused,
    );
  });
});

describe("cancelOrder", () => {
  it("gives the stock back once", async () => {
    const { orderId, variantId } = await addOrder("processing");
    await Promise.all([cancelOrder(db, orderId), cancelOrder(db, orderId)]);
    expect(await read(orderId)).toMatchObject({ status: "cancelled" });
    expect(await stockOf(variantId)).toBe(10);
  });

  it("reminds the admin of the refund only when money was paid", async () => {
    const unpaid = await addOrder("pending_payment");
    expect(await cancelOrder(db, unpaid.orderId)).toEqual({
      ok: true,
      message: "Order cancelled",
    });
    const paid = await addOrder("paid");
    await db.insert(payment).values({
      orderId: paid.orderId,
      invoiceNumber: "CANCEL1",
      requestId: "CANCEL1",
      status: "paid",
      amount: 220_000,
    });
    expect(await cancelOrder(db, paid.orderId)).toMatchObject({
      message: expect.stringContaining("Refund"),
    });
  });

  it("refuses an order that was already shipped", async () => {
    const { orderId, variantId } = await addOrder("shipped");
    expect(await cancelOrder(db, orderId)).toMatchObject(refused);
    expect(await stockOf(variantId)).toBe(8);
  });
});

it("reports an order that does not exist", async () => {
  const id = crypto.randomUUID();
  for (const result of [
    await startProcessing(db, id),
    await shipOrder(db, id, "JNE123"),
    await correctTrackingNumber(db, id, "JNE123"),
    await completeOrder(db, id),
    await cancelOrder(db, id),
  ]) {
    expect(result).toMatchObject(refused);
  }
});
