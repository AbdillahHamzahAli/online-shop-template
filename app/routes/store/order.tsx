import { data } from "react-router";
import { PaymentPanel } from "~/components/store/order/payment-panel";
import { ShipmentPanel } from "~/components/store/order/shipment-panel";
import { dbContext } from "~/lib/context.server";
import { formatRupiah } from "~/lib/format";
import { findOrder } from "~/lib/orders/queries.server";
import { orderStatusLabels } from "~/lib/orders/status";
import { requireUuid } from "~/lib/params.server";
import type { Route } from "./+types/order";

/** Whoever has the link can open the order, so the ID must stay secret. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const orderId = requireUuid(params.orderId);
  const order = await findOrder(context.get(dbContext), orderId);
  if (!order) throw data(null, { status: 404 });
  return { order };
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

export default function Order({ loaderData }: Route.ComponentProps) {
  const { order } = loaderData;
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 pt-12 md:px-8 md:pt-16">
      <h1 className="text-4xl font-semibold tracking-tight wrap-anywhere font-stretch-expanded">
        Pesanan {order.orderNumber}
      </h1>
      <p role="status">{orderStatusLabels[order.status]}</p>
      {order.status === "pending_payment" && <PaymentPanel order={order} />}
      {order.trackingNumber && <ShipmentPanel order={order} />}
      <p>Total {formatRupiah(order.total)}</p>
    </div>
  );
}
