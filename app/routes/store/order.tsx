import { data } from "react-router";
import { Costs } from "~/components/store/costs";
import { PaymentPanel } from "~/components/store/order/payment-panel";
import { SaveLink } from "~/components/store/order/save-link";
import { ShipmentPanel } from "~/components/store/order/shipment-panel";
import { configContext, dbContext } from "~/lib/context.server";
import { formatNumber, formatRupiah } from "~/lib/format";
import { findOrder } from "~/lib/orders/queries.server";
import { type OrderStatus, orderStatusLabels } from "~/lib/orders/status";
import { requireUuid } from "~/lib/params.server";
import type { Route } from "./+types/order";

/** Whoever has the link can open the order, so the ID must stay secret. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const orderId = requireUuid(params.orderId);
  const order = await findOrder(context.get(dbContext), orderId);
  if (!order) throw data(null, { status: 404 });
  const { storeUrl, doku } = context.get(configContext);
  return {
    order,
    link: `${storeUrl}/pesanan/${order.id}`,
    isPaymentOpen: doku !== null,
  };
}

export function headers() {
  return {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  const number = loaderData?.order.orderNumber ?? "";
  return [
    { title: `Pesanan ${number} | Toko Online` },
    { name: "robots", content: "noindex" },
  ];
}

/** What the status means for the shopper; unpaid orders have their own panel. */
const statusAdvice: Record<OrderStatus, string | null> = {
  pending_payment: null,
  paid: "Kami akan segera menyiapkan pesanan Anda.",
  processing: "Pesanan Anda sedang dikemas.",
  shipped: "Pesanan Anda sudah diserahkan ke kurir.",
  completed: "Terima kasih sudah berbelanja.",
  cancelled:
    "Pesanan ini tidak akan dikirim. Kalau Anda sudah membayar, dananya akan dikembalikan.",
  expired:
    "Batas waktu pembayarannya sudah lewat. Kalau Anda sudah membayar, dananya akan dikembalikan.",
  refunded: "Pembayaran Anda sudah dikembalikan.",
};

export default function Order({ loaderData }: Route.ComponentProps) {
  const { order, link, isPaymentOpen } = loaderData;
  const advice = statusAdvice[order.status];
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-12 px-4 pt-12 md:px-8 md:pt-16">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere font-stretch-expanded md:text-4xl">
          Pesanan {order.orderNumber}
        </h1>
        <div role="status" className="flex flex-col gap-1">
          <p className="text-xl font-semibold">
            {orderStatusLabels[order.status]}
          </p>
          {advice && <p>{advice}</p>}
        </div>
      </div>
      {order.status === "pending_payment" && (
        <PaymentPanel order={order} isPaymentOpen={isPaymentOpen} />
      )}
      {order.trackingNumber && <ShipmentPanel order={order} />}
      <SaveLink link={link} />
      <div className="grid items-start gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold tracking-tight font-stretch-expanded">
            Produk
          </h2>
          <ul className="border-t">
            {order.items.map((item) => (
              <li
                key={item.id}
                className="flex justify-between gap-6 border-b py-4"
              >
                <div className="min-w-0">
                  <p className="font-semibold wrap-anywhere">
                    {item.productName}
                  </p>
                  <p className="text-sm wrap-anywhere">
                    {[
                      ...Object.entries(item.options).map(
                        ([name, value]) => `${name}: ${value}`,
                      ),
                      `${formatNumber(item.quantity)} × ${formatRupiah(item.unitPrice)}`,
                    ].join(" / ")}
                  </p>
                </div>
                <p>{formatRupiah(item.unitPrice * item.quantity)}</p>
              </li>
            ))}
          </ul>
          <Costs
            subtotal={order.subtotal}
            discount={order.discount}
            voucherCode={order.voucherCode}
            shippingCost={order.shippingCost}
          />
        </section>
        <section className="flex flex-col gap-4 wrap-anywhere">
          <h2 className="text-2xl font-semibold tracking-tight font-stretch-expanded">
            Pengiriman
          </h2>
          <address className="border-t pt-4 not-italic">
            <span className="font-semibold">{order.recipientName}</span>
            <br />
            {order.phone}
            <br />
            {order.street}
            <br />
            {order.subdistrict}, {order.district}
            <br />
            {order.city}, {order.province} {order.postalCode}
          </address>
          <p>
            {order.courier.toUpperCase()} {order.courierService}
          </p>
          <p>{order.customerEmail}</p>
          {order.note && <p>Catatan: {order.note}</p>}
        </section>
      </div>
    </div>
  );
}
