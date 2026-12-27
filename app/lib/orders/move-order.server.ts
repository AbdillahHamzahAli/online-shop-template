import { asc, eq, sql } from "drizzle-orm";
import { order, orderItem, productVariant, voucher } from "~/db/schema";
import type { Tx } from "~/lib/catalog/lock-product.server";
import { logEvent } from "~/lib/server/log.server";
import { onCommit } from "~/lib/server/transaction.server";
import { canMove, type OrderStatus } from "./status";

/**
 * - `moved`: the status changed now.
 * - `already`: the order had this status, so a repeated call changes nothing.
 * - `refused`: the order cannot go there from its current status.
 */
export type MoveResult = "moved" | "already" | "refused" | "missing";

/**
 * The only place that changes `order.status`. It locks the order until the
 * transaction ends, so call it before reading what the decision depends on.
 */
export async function moveOrder(
  tx: Tx,
  orderId: string,
  to: OrderStatus,
): Promise<MoveResult> {
  const current = await lockOrder(tx, orderId);
  if (!current) return "missing";
  if (current.status === to) return "already";
  if (!canMove(current.status, to)) return "refused";

  await tx
    .update(order)
    .set({
      status: to,
      ...(to === "paid" && { paidAt: new Date() }),
      ...(to === "shipped" && { shippedAt: new Date() }),
    })
    .where(eq(order.id, orderId));
  if (to === "cancelled" || to === "expired") {
    await giveBack(tx, orderId, current.voucherId);
  }
  onCommit(tx, () =>
    logEvent("The status of an order changed", {
      orderNumber: current.orderNumber,
      from: current.status,
      to,
    }),
  );
  return "moved";
}

/** Lock an order until the transaction ends. */
export async function lockOrder(tx: Tx, orderId: string) {
  const [locked] = await tx
    .select({
      orderNumber: order.orderNumber,
      status: order.status,
      voucherId: order.voucherId,
      total: order.total,
      expiresAt: order.expiresAt,
    })
    .from(order)
    .where(eq(order.id, orderId))
    .for("update");
  return locked;
}

async function giveBack(tx: Tx, orderId: string, voucherId: string | null) {
  const items = await tx
    .select({ variantId: orderItem.variantId, quantity: orderItem.quantity })
    .from(orderItem)
    .where(eq(orderItem.orderId, orderId))
    // Checkout takes stock in the same order, which prevents deadlocks.
    .orderBy(asc(orderItem.variantId));
  for (const { variantId, quantity } of items) {
    if (!variantId) continue;
    await tx
      .update(productVariant)
      .set({ stock: sql`${productVariant.stock} + ${quantity}` })
      .where(eq(productVariant.id, variantId));
  }
  if (voucherId) {
    await tx
      .update(voucher)
      .set({ usedCount: sql`${voucher.usedCount} - 1` })
      .where(eq(voucher.id, voucherId));
  }
}
