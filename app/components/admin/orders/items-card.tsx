import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { formatNumber, formatRupiah } from "~/lib/format";
import type { AdminOrder } from "~/lib/orders/admin-orders.server";

export function ItemsCard({ order }: { order: AdminOrder }) {
  const voucher = order.voucherCode ? ` (${order.voucherCode})` : "";
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Items</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col divide-y">
          {order.items.map((item) => (
            <li
              key={item.id}
              className="flex justify-between gap-4 py-3 first:pt-0"
            >
              <div className="min-w-0 wrap-anywhere">
                <p className="font-medium">
                  {item.quantity} × {item.productName}
                </p>
                <p className="text-muted-foreground">
                  {[...Object.values(item.options), item.sku].join(", ")}
                </p>
                <p className="text-muted-foreground tabular-nums">
                  {formatRupiah(item.unitPrice)} each
                </p>
              </div>
              <p className="shrink-0 tabular-nums">
                {formatRupiah(item.unitPrice * item.quantity)}
              </p>
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-1 border-t pt-4 tabular-nums">
          <Amount label="Subtotal" amount={order.subtotal} />
          {order.discount > 0 && (
            <Amount label={`Discount${voucher}`} amount={-order.discount} />
          )}
          <Amount
            label={`Shipping, ${formatNumber(order.weightGrams)} g`}
            amount={order.shippingCost}
          />
          <Amount label="Total" amount={order.total} isTotal />
        </dl>
      </CardContent>
    </Card>
  );
}

type AmountProps = { label: string; amount: number; isTotal?: boolean };

function Amount({ label, amount, isTotal }: AmountProps) {
  return (
    <div className={`flex justify-between gap-4 ${isTotal ? "font-medium" : ""}`}>
      <dt className="min-w-0 wrap-anywhere">{label}</dt>
      <dd className="shrink-0">{formatRupiah(amount)}</dd>
    </div>
  );
}
