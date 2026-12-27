import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "~/db/client.server";
import { payment, paymentNotification } from "~/db/schema";
import { lockOrder } from "~/lib/orders/move-order.server";
import { transact } from "~/lib/server/transaction.server";
import type { transactionSchema } from "./doku.server";
import { settlePayment } from "./settle-payment.server";

type Notification = {
  /** The Request-Id header; DOKU repeats it when it sends one again. */
  requestId: string;
  /** Everything DOKU sent, kept for looking into problems. */
  payload: unknown;
  transaction: z.output<typeof transactionSchema>;
};

/**
 * `unknownInvoice` and `wrongAmount` are stored but not handled, so the same
 * notification is looked at again when DOKU repeats it.
 */
export type NotificationResult = "handled" | "unknownInvoice" | "wrongAmount";

/** Process a notification whose signature was verified. Safe to repeat. */
export function handleNotification(
  db: Db,
  { requestId, payload, transaction: received }: Notification,
): Promise<NotificationResult> {
  const { order, transaction, channel } = received;
  return transact(db, async (tx) => {
    const [target] = await tx
      .select({ id: payment.id, orderId: payment.orderId })
      .from(payment)
      .where(eq(payment.invoiceNumber, order.invoice_number));

    // The order comes first in every lock. When the same notification arrives
    // twice at once, the second waits here until the first is committed.
    if (target) await lockOrder(tx, target.orderId);
    await tx
      .insert(paymentNotification)
      .values({ requestId, paymentId: target?.id, payload })
      .onConflictDoNothing();
    const [stored] = await tx
      .select({ processedAt: paymentNotification.processedAt })
      .from(paymentNotification)
      .where(eq(paymentNotification.requestId, requestId));
    if (stored.processedAt) return "handled";

    if (!target) return "unknownInvoice";
    // Only SUCCESS matters. After FAILED, shoppers can try another method, and
    // refunds are recorded where they are made.
    if (transaction.status === "SUCCESS") {
      const settled = await settlePayment(tx, target, {
        amount: order.amount,
        channel: channel?.id,
      });
      if (settled === "wrongAmount") return "wrongAmount";
    }
    await tx
      .update(paymentNotification)
      .set({ processedAt: new Date() })
      .where(eq(paymentNotification.requestId, requestId));
    return "handled";
  });
}
