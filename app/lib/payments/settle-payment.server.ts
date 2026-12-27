import { and, eq, ne } from "drizzle-orm";
import { payment } from "~/db/schema";
import type { Tx } from "~/lib/catalog/lock-product.server";
import { lockOrder, moveOrder } from "~/lib/orders/move-order.server";
import { logError, logEvent } from "~/lib/server/log.server";
import { onCommit } from "~/lib/server/transaction.server";

export type SettleResult = "settled" | "already" | "wrongAmount";

/**
 * Record that DOKU received the money of a payment, and mark its order as paid.
 * Safe to repeat. Money for an order that expired or was cancelled leaves the
 * order as it is: the paid payment shows that a refund is due.
 */
export async function settlePayment(
  tx: Tx,
  { id, orderId }: { id: string; orderId: string },
  received: { amount: number; channel?: string },
): Promise<SettleResult> {
  // Orders are locked before anything else that belongs to them.
  await lockOrder(tx, orderId);
  const [current] = await tx
    .select({
      status: payment.status,
      amount: payment.amount,
      invoiceNumber: payment.invoiceNumber,
    })
    .from(payment)
    .where(eq(payment.id, id));
  if (current.status === "paid") return "already";
  if (current.amount !== received.amount) return "wrongAmount";

  await tx
    .update(payment)
    .set({ status: "paid", paidAt: new Date(), channel: received.channel })
    .where(and(eq(payment.id, id), ne(payment.status, "paid")));
  const fields = { paymentId: id, invoiceNumber: current.invoiceNumber };
  onCommit(tx, () =>
    logEvent("A payment was received", { ...fields, ...received }),
  );
  const moved = await moveOrder(tx, orderId, "paid");
  if (moved !== "moved") {
    onCommit(tx, () =>
      logError("A refund is due: the order was not payable any more", fields),
    );
  }
  return "settled";
}
