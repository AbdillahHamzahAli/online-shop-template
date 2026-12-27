import { and, asc, eq, isNotNull, lt, or } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { order, payment } from "~/db/schema";
import { moveOrder } from "~/lib/orders/move-order.server";
import type { Config } from "~/lib/server/config.server";
import { settleIfPaid } from "./check-payment.server";

/**
 * Time for the notification of a payment made in the last minute. Check Status
 * is only dependable from 60 seconds after a payment.
 */
const GRACE_MS = 10 * 60_000;

/**
 * Expires unpaid orders whose time is up. Also closes payments that were still
 * open when their order was cancelled, in case the shopper paid after all.
 */
export async function expireOrders(
  db: Db,
  { doku }: Pick<Config, "doku">,
): Promise<void> {
  const due = await db
    .select({
      orderId: order.id,
      payment: {
        id: payment.id,
        orderId: payment.orderId,
        invoiceNumber: payment.invoiceNumber,
      },
    })
    .from(order)
    .leftJoin(
      payment,
      and(eq(payment.orderId, order.id), eq(payment.status, "pending")),
    )
    .where(
      and(
        lt(order.expiresAt, new Date(Date.now() - GRACE_MS)),
        or(eq(order.status, "pending_payment"), isNotNull(payment.id)),
      ),
    )
    .orderBy(asc(order.expiresAt));

  for (const { orderId, payment } of due) {
    try {
      const isPaid = payment !== null && (await settleIfPaid(db, doku, payment));
      if (!isPaid) await expireOrder(db, orderId);
    } catch (error) {
      // The next run tries again.
      console.error(`Order ${orderId} could not be expired`, error);
    }
  }
}

async function expireOrder(db: Db, orderId: string) {
  await db.transaction(async (tx) => {
    // Refused when the order was paid or cancelled in the meantime. The payment
    // is then no longer pending, or it is closed below.
    await moveOrder(tx, orderId, "expired");
    await tx
      .update(payment)
      .set({ status: "expired" })
      .where(and(eq(payment.orderId, orderId), eq(payment.status, "pending")));
  });
}
