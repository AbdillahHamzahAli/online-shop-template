import { and, asc, eq, isNotNull, lt, or } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { order, payment } from "~/db/schema";
import { moveOrder } from "~/lib/orders/move-order.server";
import type { Config } from "~/lib/server/config.server";
import { logError } from "~/lib/server/log.server";
import { transact } from "~/lib/server/transaction.server";
import { settleIfPaid } from "./check-payment.server";

/**
 * Time for the notification of a payment made in the last minute. Check Status
 * is only dependable from 60 seconds after a payment.
 */
const GRACE_MS = 10 * 60_000;

/** How many orders were due, and what became of them. */
type ExpirySummary = {
  due: number;
  expired: number;
  paid: number;
  failed: number;
};

/**
 * Expires unpaid orders whose time is up. Also closes payments that were still
 * open when their order was cancelled, in case the shopper paid after all.
 */
export async function expireOrders(
  db: Db,
  { doku }: Pick<Config, "doku">,
): Promise<ExpirySummary> {
  const due = await db
    .select({
      orderId: order.id,
      orderNumber: order.orderNumber,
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

  const summary = { due: due.length, expired: 0, paid: 0, failed: 0 };
  for (const { orderId, orderNumber, payment } of due) {
    try {
      const isPaid = payment !== null && (await settleIfPaid(db, doku, payment));
      if (!isPaid) await expireOrder(db, orderId);
      summary[isPaid ? "paid" : "expired"]++;
    } catch (error) {
      // The next run tries again.
      logError("An order could not be expired", { orderNumber }, error);
      summary.failed++;
    }
  }
  return summary;
}

async function expireOrder(db: Db, orderId: string) {
  await transact(db, async (tx) => {
    // Refused when the order was paid or cancelled in the meantime. The payment
    // is then no longer pending, or it is closed below.
    await moveOrder(tx, orderId, "expired");
    await tx
      .update(payment)
      .set({ status: "expired" })
      .where(and(eq(payment.orderId, orderId), eq(payment.status, "pending")));
  });
}
