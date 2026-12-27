import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { order, productVariant, voucher } from "~/db/schema";
import { moveOrder } from "~/lib/orders/move-order.server";
import type { OrderStatus } from "~/lib/orders/status";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});

const move = (orderId: string, to: OrderStatus) =>
  db.transaction((tx) => moveOrder(tx, orderId, to));

async function stockOf(variantId: string) {
  const [row] = await db
    .select({ stock: productVariant.stock })
    .from(productVariant)
    .where(eq(productVariant.id, variantId));
  return row.stock;
}

async function usesOf(voucherId: string) {
  const [row] = await db
    .select({ usedCount: voucher.usedCount })
    .from(voucher)
    .where(eq(voucher.id, voucherId));
  return row.usedCount;
}

async function addVoucher(code: string) {
  const [row] = await db
    .insert(voucher)
    .values({ code, type: "fixed", value: 5000, usedCount: 3 })
    .returning();
  return row.id;
}

describe("moveOrder", () => {
  it.each(["expired", "cancelled"] as const)(
    "gives stock and voucher use back once when %s",
    async (to) => {
      const voucherId = await addVoucher(to.toUpperCase());
      const { order, variant } = await createTestOrder(db, { voucherId });
      expect(await move(order.id, to)).toBe("moved");
      expect(await move(order.id, to)).toBe("already");
      expect(await stockOf(variant.id)).toBe(10);
      expect(await usesOf(voucherId)).toBe(2);
    },
  );

  it("does not expire a paid order", async () => {
    const { order, variant } = await createTestOrder(db);
    expect(await move(order.id, "paid")).toBe("moved");
    expect(await move(order.id, "expired")).toBe("refused");
    expect(await stockOf(variant.id)).toBe(8);
  });

  it("gives stock back when a paid order is cancelled, not on its refund", async () => {
    const { order, variant } = await createTestOrder(db);
    await move(order.id, "paid");
    expect(await move(order.id, "refunded")).toBe("refused");
    await move(order.id, "cancelled");
    expect(await move(order.id, "refunded")).toBe("moved");
    expect(await stockOf(variant.id)).toBe(10);
  });

  it("records when an order was paid and shipped", async () => {
    const created = await createTestOrder(db);
    await move(created.order.id, "paid");
    await move(created.order.id, "shipped");
    const [row] = await db
      .select()
      .from(order)
      .where(eq(order.id, created.order.id));
    expect(row).toMatchObject({
      status: "shipped",
      paidAt: expect.any(Date),
      shippedAt: expect.any(Date),
    });
  });

  it("reports an unknown order", async () => {
    expect(await move(crypto.randomUUID(), "paid")).toBe("missing");
  });
});
