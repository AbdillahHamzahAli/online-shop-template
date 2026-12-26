import type { orderStatus } from "~/db/schema";

export type OrderStatus = (typeof orderStatus.enumValues)[number];

/**
 * Where an order can go from each status. Stock and voucher use are given back
 * on the way into `cancelled` and `expired`, and nowhere else. So a paid order
 * that never shipped is cancelled first and refunded after that.
 */
const nextStatuses: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ["paid", "cancelled", "expired"],
  paid: ["processing", "shipped", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["completed", "refunded"],
  completed: ["refunded"],
  cancelled: ["refunded"],
  // A payment can still arrive after the order expired.
  expired: ["refunded"],
  refunded: [],
};

export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  return nextStatuses[from].includes(to);
}

/** For shoppers. */
export const orderStatusLabels: Record<OrderStatus, string> = {
  pending_payment: "Menunggu pembayaran",
  paid: "Sudah dibayar",
  processing: "Sedang disiapkan",
  shipped: "Dalam pengiriman",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  expired: "Kedaluwarsa",
  refunded: "Dana dikembalikan",
};
