import { and, eq, gte, inArray, or, sql } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { order, payment, refund } from "~/db/schema";
import type { Tx } from "~/lib/catalog/lock-product.server";
import type { ActionResult } from "~/lib/form";
import { formatRupiah } from "~/lib/format";
import { possibleActions } from "~/lib/orders/actions";
import {
  hasPendingRefund,
  hasUnrefundedPayment,
} from "~/lib/orders/admin-orders.server";
import { lockOrder, moveOrder } from "~/lib/orders/move-order.server";
import { logEvent } from "~/lib/server/log.server";
import { onCommit, transact } from "~/lib/server/transaction.server";

// DOKU documents no refund API for Checkout payments, so an admin carries out
// every refund by hand: in the DOKU dashboard (`online`) or from the store's
// bank account (`bank_transfer`). A refund is recorded first, which reserves
// its amount, and closed once the money was sent or could not be sent.

export type RefundInput = {
  paymentId: string;
  /** Made by the form, so sending it twice creates one refund. */
  requestId: string;
  amount: number;
  reason: string;
} & (
  | { method: "online" }
  | {
      method: "bank_transfer";
      bankName: string;
      bankAccountNumber: string;
      bankAccountName: string;
    }
);

type Failure = ActionResult & { ok: false };

const orderGone: Failure = {
  ok: false,
  formError: "This order no longer exists.",
};
const refundGone: Failure = {
  ok: false,
  formError: "This refund does not belong to this order.",
};

/** Records a refund to carry out and reserves its amount. */
export async function createRefund(
  db: Db,
  orderId: string,
  adminId: string,
  input: RefundInput,
): Promise<ActionResult> {
  try {
    return await transact(db, (tx) =>
      reserveRefund(tx, orderId, adminId, input),
    );
  } catch {
    // The original error is dropped on purpose: Drizzle puts the query
    // parameters in its message, the account number included.
    throw new Error("Could not save the refund.");
  }
}

async function reserveRefund(
  tx: Tx,
  orderId: string,
  adminId: string,
  input: RefundInput,
): Promise<ActionResult> {
  const { paymentId, requestId, amount } = input;
  const current = await lockOrder(tx, orderId);
  if (!current) return orderGone;

  const recorded: ActionResult = {
    ok: true,
    message: `Refund of ${formatRupiah(amount)} recorded. Send the money next.`,
  };
  const [earlier] = await tx
    .select({ paymentId: refund.paymentId, amount: refund.amount })
    .from(refund)
    .where(eq(refund.requestId, requestId));
  if (earlier) {
    return earlier.paymentId === paymentId && earlier.amount === amount
      ? recorded
      : {
          ok: false,
          formError:
            "This form was already used for another refund. Close it and try again.",
        };
  }
  if (!possibleActions(current.status).refund) {
    return {
      ok: false,
      formError: "Cancel this order first, so that its stock is returned.",
    };
  }

  const ownPayment = and(
    eq(payment.id, paymentId),
    eq(payment.orderId, orderId),
    eq(payment.status, "paid"),
  );
  const reserved = await tx
    .update(payment)
    .set({ refundedAmount: sql`${payment.refundedAmount} + ${amount}` })
    .where(
      and(
        ownPayment,
        gte(sql`${payment.amount} - ${payment.refundedAmount}`, amount),
      ),
    )
    .returning({ id: payment.id });
  if (reserved.length === 0) {
    const [paid] = await tx
      .select({
        left: sql<string>`${payment.amount} - ${payment.refundedAmount}`,
      })
      .from(payment)
      .where(ownPayment);
    if (!paid) {
      return { ok: false, formError: "This payment cannot be refunded." };
    }
    const left = formatRupiah(Number(paid.left));
    return {
      ok: false,
      fieldErrors: { amount: [`Only ${left} is left to refund.`] },
    };
  }
  const [created] = await tx
    .insert(refund)
    .values({ ...input, createdBy: adminId })
    .returning({ id: refund.id });
  // Never the bank account, which is in `input` as well.
  onCommit(tx, () =>
    logEvent("A refund was recorded", {
      orderNumber: current.orderNumber,
      paymentId,
      refundId: created.id,
      amount,
      method: input.method,
    }),
  );
  return recorded;
}

/**
 * The money was sent. When nothing of the order's payments is left, the order
 * becomes `refunded`.
 */
export function completeRefund(
  db: Db,
  orderId: string,
  refundId: string,
  reference: string,
): Promise<ActionResult> {
  return transact(db, async (tx) => {
    const current = await lockOrder(tx, orderId);
    if (!current) return orderGone;
    const [completed] = await tx
      .update(refund)
      .set({ status: "succeeded", reference, completedAt: new Date() })
      .where(and(isRefundOf(tx, orderId, refundId), isPending))
      .returning({ paymentId: refund.paymentId, amount: refund.amount });
    if (!completed) {
      const earlier = await findRefund(tx, orderId, refundId);
      if (!earlier) return refundGone;
      return earlier.status === "succeeded" && earlier.reference === reference
        ? { ok: true, message: "Refund completed" }
        : alreadyClosed(earlier.status);
    }
    onCommit(tx, () =>
      logEvent("A refund was completed", {
        orderNumber: current.orderNumber,
        refundId,
        ...completed,
      }),
    );

    const [open] = await tx
      .select({ id: order.id })
      .from(order)
      .where(
        and(
          eq(order.id, orderId),
          or(hasUnrefundedPayment(tx), hasPendingRefund(tx)),
        ),
      );
    if (open) return { ok: true, message: "Refund completed" };
    const moved = await moveOrder(tx, orderId, "refunded");
    if (moved !== "moved" && moved !== "already") {
      throw new Error(
        `Order ${current.orderNumber} could not become refunded: ${moved}`,
      );
    }
    return { ok: true, message: "Refund completed. Everything was refunded." };
  });
}

/** The money could not be sent, so its amount can be refunded again. */
export function failRefund(
  db: Db,
  orderId: string,
  refundId: string,
): Promise<ActionResult> {
  return transact(db, async (tx) => {
    const current = await lockOrder(tx, orderId);
    if (!current) return orderGone;
    const [failed] = await tx
      .update(refund)
      .set({ status: "failed" })
      .where(and(isRefundOf(tx, orderId, refundId), isPending))
      .returning({ paymentId: refund.paymentId, amount: refund.amount });
    if (failed) {
      await tx
        .update(payment)
        .set({
          refundedAmount: sql`${payment.refundedAmount} - ${failed.amount}`,
        })
        .where(eq(payment.id, failed.paymentId));
      onCommit(tx, () =>
        logEvent("A refund was marked as failed", {
          orderNumber: current.orderNumber,
          refundId,
          ...failed,
        }),
      );
    } else {
      const earlier = await findRefund(tx, orderId, refundId);
      if (!earlier) return refundGone;
      if (earlier.status !== "failed") return alreadyClosed(earlier.status);
    }
    return {
      ok: true,
      message: "Refund marked as failed. Its amount can be refunded again.",
    };
  });
}

const isPending = eq(refund.status, "pending");

function isRefundOf(tx: Tx, orderId: string, refundId: string) {
  return and(
    eq(refund.id, refundId),
    inArray(
      refund.paymentId,
      tx
        .select({ id: payment.id })
        .from(payment)
        .where(eq(payment.orderId, orderId)),
    ),
  );
}

async function findRefund(tx: Tx, orderId: string, refundId: string) {
  const [row] = await tx
    .select({ status: refund.status, reference: refund.reference })
    .from(refund)
    .where(isRefundOf(tx, orderId, refundId));
  return row;
}

function alreadyClosed(status: string): Failure {
  return {
    ok: false,
    formError: `This refund was already marked as ${status}.`,
  };
}
