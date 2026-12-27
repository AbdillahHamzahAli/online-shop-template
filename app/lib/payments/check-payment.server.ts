import { and, eq, isNotNull } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { payment } from "~/db/schema";
import type { DokuConfig } from "~/lib/server/config.server";
import { transact } from "~/lib/server/transaction.server";
import { checkPayment } from "./doku.server";
import { settlePayment } from "./settle-payment.server";

type OpenPayment = { id: string; orderId: string; invoiceNumber: string };

/**
 * Ask DOKU whether a payment was made, and settle it if so. Throws when DOKU
 * gives no certain answer.
 */
export async function settleIfPaid(
  db: Db,
  doku: DokuConfig | null,
  payment: OpenPayment,
): Promise<boolean> {
  if (!doku) throw new Error("The DOKU keys are not set");
  const check = await checkPayment(doku, payment.invoiceNumber);
  if (check.status === "unknown") throw new Error("DOKU gave no answer");
  if (check.status === "unpaid") return false;
  const settled = await transact(db, (tx) =>
    settlePayment(tx, payment, check),
  );
  if (settled === "wrongAmount") {
    throw new Error(`DOKU received ${check.amount} for ${payment.id}`);
  }
  return true;
}

/**
 * Look for a payment that DOKU received but did not report (yet): notifications
 * can be late, and never reach a store on localhost. Only asks DOKU when the
 * shopper has a payment page.
 */
export async function checkOrderPayment(
  db: Db,
  doku: DokuConfig | null,
  orderId: string,
): Promise<void> {
  const [open] = await db
    .select({
      id: payment.id,
      orderId: payment.orderId,
      invoiceNumber: payment.invoiceNumber,
    })
    .from(payment)
    .where(
      and(
        eq(payment.orderId, orderId),
        eq(payment.status, "pending"),
        isNotNull(payment.checkoutUrl),
      ),
    );
  if (open) await settleIfPaid(db, doku, open);
}
