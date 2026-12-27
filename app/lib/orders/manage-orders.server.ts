import { and, eq } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { order, payment } from "~/db/schema";
import type { ActionResult } from "~/lib/form";
import { logEvent } from "~/lib/server/log.server";
import { onCommit, transact } from "~/lib/server/transaction.server";
import { possibleActions } from "./actions";
import { lockOrder, type MoveResult, moveOrder } from "./move-order.server";

type Failure = ActionResult & { ok: false };

const orderGone: Failure = {
  ok: false,
  formError: "This order no longer exists.",
};
const orderChanged: Failure = {
  ok: false,
  formError:
    "This is not possible in the current status of the order. It may have changed since you opened this page.",
};

export function startProcessing(
  db: Db,
  orderId: string,
): Promise<ActionResult> {
  return transact(
    db,
    async (tx) =>
      moveFailure(await moveOrder(tx, orderId, "processing")) ?? {
        ok: true,
        message: "Order is being processed",
      },
  );
}

export function shipOrder(
  db: Db,
  orderId: string,
  trackingNumber: string,
): Promise<ActionResult> {
  return transact(db, async (tx) => {
    const result = await moveOrder(tx, orderId, "shipped");
    const failure = moveFailure(result);
    if (failure) return failure;
    if (result === "already") {
      const [current] = await tx
        .select({ trackingNumber: order.trackingNumber })
        .from(order)
        .where(eq(order.id, orderId));
      if (current.trackingNumber !== trackingNumber) {
        return {
          ok: false,
          formError: `This order was already shipped with ${current.trackingNumber}. Correct that number instead.`,
        };
      }
    } else {
      await tx
        .update(order)
        .set({ trackingNumber })
        .where(eq(order.id, orderId));
    }
    return { ok: true, message: "Order shipped" };
  });
}

export function correctTrackingNumber(
  db: Db,
  orderId: string,
  trackingNumber: string,
): Promise<ActionResult> {
  return transact(db, async (tx) => {
    const current = await lockOrder(tx, orderId);
    if (!current) return orderGone;
    if (!possibleActions(current.status).correctTracking) return orderChanged;
    await tx
      .update(order)
      .set({ trackingNumber })
      .where(eq(order.id, orderId));
    onCommit(tx, () =>
      logEvent("The tracking number of an order was corrected", {
        orderNumber: current.orderNumber,
      }),
    );
    return { ok: true, message: "Tracking number saved" };
  });
}

export function completeOrder(db: Db, orderId: string): Promise<ActionResult> {
  return transact(
    db,
    async (tx) =>
      moveFailure(await moveOrder(tx, orderId, "completed")) ?? {
        ok: true,
        message: "Order completed",
      },
  );
}

/** Gives the stock back. Money that was paid is refunded separately. */
export function cancelOrder(db: Db, orderId: string): Promise<ActionResult> {
  return transact(db, async (tx) => {
    const failure = moveFailure(await moveOrder(tx, orderId, "cancelled"));
    if (failure) return failure;
    const paidPayments = await tx.$count(
      payment,
      and(eq(payment.orderId, orderId), eq(payment.status, "paid")),
    );
    return {
      ok: true,
      message:
        paidPayments > 0
          ? "Order cancelled. Refund the payment next."
          : "Order cancelled",
    };
  });
}

function moveFailure(result: MoveResult): Failure | undefined {
  if (result === "missing") return orderGone;
  if (result === "refused") return orderChanged;
}
