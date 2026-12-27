import { Costs } from "~/components/store/costs";
import { ProductPhoto } from "~/components/store/product-photo";
import { formatNumber, formatRupiah } from "~/lib/format";
import type { OrderDetails } from "~/lib/orders/queries.server";

type OrderItem = OrderDetails["items"][number];

/** What was ordered and what it costs. */
export function OrderSummary({ order }: { order: OrderDetails }) {
  return (
    <section aria-label="Order summary" className="flex flex-col gap-8">
      <ul className="flex flex-col gap-5">
        {order.items.map((item) => (
          <SummaryItem key={item.id} item={item} />
        ))}
      </ul>
      <Costs
        subtotal={order.subtotal}
        discount={order.discount}
        voucherCode={order.voucherCode}
        shippingCost={order.shippingCost}
      />
    </section>
  );
}

function SummaryItem({ item }: { item: OrderItem }) {
  const { productName, options, quantity, unitPrice, image } = item;
  const remarks = Object.entries(options).map(
    ([name, value]) => `${name}: ${value}`,
  );
  if (quantity > 1) remarks.push(`${formatRupiah(unitPrice)} each`);
  return (
    <li className="flex items-center gap-4">
      <div className="relative w-16 shrink-0">
        <ProductPhoto
          image={image && { ...image, alt: "" }}
          className="bg-background"
        />
        <p className="absolute -top-2.5 -right-2.5 flex h-6 min-w-6 items-center justify-center bg-foreground px-1.5 text-xs font-semibold text-background">
          <span className="sr-only">Quantity: </span>
          {formatNumber(quantity)}
        </p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold wrap-anywhere">{productName}</p>
        {remarks.length > 0 && (
          <p className="text-sm wrap-anywhere">{remarks.join(" / ")}</p>
        )}
      </div>
      <p className="shrink-0">{formatRupiah(unitPrice * quantity)}</p>
    </li>
  );
}
