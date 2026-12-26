import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { formatRupiah } from "~/lib/format";
import type { AdminOrder } from "~/lib/orders/admin-orders.server";
import { formatDateTime } from "~/lib/orders/dates";
import { channelName } from "./channel-name";

export function HistoryCard({ order }: { order: AdminOrder }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>History</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-3">
          {orderHistory(order).map(({ label, at }) => (
            <li key={`${label} ${at.getTime()}`}>
              <p>{label}</p>
              <p className="text-muted-foreground">{formatDateTime(at)}</p>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

/** What the database has a time for, oldest first. */
function orderHistory(order: AdminOrder) {
  const events: { label: string; at: Date | null }[] = [
    { label: "Ordered", at: order.createdAt },
    { label: "Shipped", at: order.shippedAt },
  ];
  // Without a payment, a voucher covered everything.
  if (!order.payments.some(({ paidAt }) => paidAt)) {
    events.push({ label: "Paid", at: order.paidAt });
  }
  for (const { amount, channel, paidAt, refunds } of order.payments) {
    const via = channel ? ` with ${channelName(channel)}` : "";
    events.push({ label: `Paid ${formatRupiah(amount)}${via}`, at: paidAt });
    for (const refund of refunds) {
      const label = `Refund of ${formatRupiah(refund.amount)}`;
      events.push(
        { label: `${label} recorded`, at: refund.createdAt },
        { label: `${label} sent`, at: refund.completedAt },
      );
    }
  }
  return events
    .filter((event): event is { label: string; at: Date } => event.at !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}
