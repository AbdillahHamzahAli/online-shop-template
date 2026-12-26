import { canMove, type OrderStatus } from "./status";

/** What an admin can do with an order in this status. */
export function possibleActions(status: OrderStatus) {
  return {
    process: canMove(status, "processing"),
    ship: canMove(status, "shipped"),
    correctTracking: status === "shipped",
    complete: canMove(status, "completed"),
    cancel: canMove(status, "cancelled"),
    // A payment can arrive after the order was already refunded.
    refund: canMove(status, "refunded") || status === "refunded",
  };
}
