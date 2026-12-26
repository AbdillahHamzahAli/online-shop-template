import { Badge } from "~/components/ui/badge";
import type { OrderStatus } from "~/lib/orders/status";

const badges = {
  pending_payment: { label: "Awaiting payment", variant: "outline" },
  paid: { label: "Paid", variant: "default" },
  processing: { label: "Processing", variant: "default" },
  shipped: { label: "Shipped", variant: "secondary" },
  completed: { label: "Completed", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "outline" },
  expired: { label: "Expired", variant: "outline" },
  refunded: { label: "Refunded", variant: "outline" },
} as const satisfies Record<OrderStatus, unknown>;

export const statusOptions = Object.entries(badges).map(
  ([value, { label }]) => ({ value: value as OrderStatus, label }),
);

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { label, variant } = badges[status];
  return <Badge variant={variant}>{label}</Badge>;
}

export function NeedsRefundBadge() {
  return <Badge variant="destructive">Needs refund</Badge>;
}
