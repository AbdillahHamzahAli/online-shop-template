import { and, asc, eq, isNotNull, lt, or } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { order, payment } from "~/db/schema";
import type { Config, DokuConfig } from "~/lib/config.server";
import { moveOrder } from "~/lib/orders/move-order.server";
import { checkPayment } from "./doku.server";
import { settlePayment } from "./settle-payment.server";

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

type OpenPayment = { id: string; orderId: string; invoiceNumber: string };

/** Throws when it is not certain whether the payment was made. */
async function settleIfPaid(
  db: Db,
  doku: DokuConfig | null,
  payment: OpenPayment,
): Promise<boolean> {
  if (!doku) throw new Error("The DOKU keys are not set");
  const check = await checkPayment(doku, payment.invoiceNumber);
  if (check.status === "unknown") throw new Error("DOKU gave no answer");
  if (check.status === "unpaid") return false;
  const settled = await db.transaction((tx) =>
    settlePayment(tx, payment, check),
  );
  if (settled === "wrongAmount") {
    throw new Error(`DOKU received ${check.amount} for ${payment.id}`);
  }
  return true;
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
