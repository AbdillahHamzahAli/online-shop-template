import { ArrowLeftIcon } from "lucide-react";
import { data, Link } from "react-router";
import { orderActionSchema } from "~/components/admin/orders/forms.server";
import { HistoryCard } from "~/components/admin/orders/history-card";
import { ItemsCard } from "~/components/admin/orders/items-card";
import { OrderActions } from "~/components/admin/orders/order-actions";
import {
  NeedsRefundBadge,
  OrderStatusBadge,
} from "~/components/admin/orders/order-status";
import { PaymentCard } from "~/components/admin/orders/payment-card";
import {
  AddressCard,
  ShipmentCard,
} from "~/components/admin/orders/shipping-card";
import { type ActionResult, parseForm } from "~/lib/form";
import { findAdminOrder } from "~/lib/orders/admin-orders.server";
import {
  cancelOrder,
  completeOrder,
  correctTrackingNumber,
  shipOrder,
  startProcessing,
} from "~/lib/orders/manage-orders.server";
import {
  completeRefund,
  createRefund,
  failRefund,
} from "~/lib/payments/refunds.server";
import { adminContext, dbContext } from "~/lib/server/context.server";
import { requireUuid } from "~/lib/server/params.server";
import { logRefusal } from "~/lib/server/log.server";
import type { Route } from "./+types/order";

export async function loader({ params, context }: Route.LoaderArgs) {
  const orderId = requireUuid(params.orderId);
  const order = await findAdminOrder(context.get(dbContext), orderId);
  if (!order) throw data(null, { status: 404, statusText: "Not Found" });
  return { order };
}

export async function action({
  request,
  params,
  context,
}: Route.ActionArgs): Promise<ActionResult> {
  const orderId = requireUuid(params.orderId);
  const db = context.get(dbContext);
  const form = parseForm(orderActionSchema, await request.formData());
  if (!form.ok) return form;

  const { data } = form;
  switch (data.intent) {
    case "process":
      return logRefusal(startProcessing(db, orderId));
    case "ship":
      return logRefusal(shipOrder(db, orderId, data.trackingNumber));
    case "correct-tracking":
      return logRefusal(
        correctTrackingNumber(db, orderId, data.trackingNumber),
      );
    case "complete":
      return logRefusal(completeOrder(db, orderId));
    case "cancel":
      return logRefusal(cancelOrder(db, orderId));
    case "refund": {
      const { intent: _, ...input } = data;
      return logRefusal(
        createRefund(db, orderId, context.get(adminContext).id, input),
      );
    }
    case "complete-refund":
      return logRefusal(
        completeRefund(db, orderId, data.refundId, data.reference),
      );
    case "fail-refund":
      return logRefusal(failRefund(db, orderId, data.refundId));
  }
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    { title: `Order ${loaderData?.order.orderNumber ?? ""} | Admin` },
  ];
}

export default function Order({ loaderData }: Route.ComponentProps) {
  const { order } = loaderData;
  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <Link
          to="/admin/orders"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          Orders
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 text-2xl font-semibold wrap-anywhere">
            {order.orderNumber}
          </h1>
          <OrderStatusBadge status={order.status} />
          {order.needsRefund && <NeedsRefundBadge />}
        </div>
      </div>
      <OrderActions order={order} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <ItemsCard order={order} />
          <PaymentCard order={order} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <AddressCard order={order} />
          <ShipmentCard order={order} />
          <HistoryCard order={order} />
        </div>
      </div>
    </>
  );
}
