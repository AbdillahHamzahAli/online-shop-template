import {
  CheckIcon,
  ClockIcon,
  type LucideIcon,
  PackageIcon,
  TruckIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { data, Link } from "react-router";
import { OrderDetails } from "~/components/store/order/order-details";
import { OrderSummary } from "~/components/store/order/order-summary";
import { PaymentPanel } from "~/components/store/order/payment-panel";
import { SaveLink } from "~/components/store/order/save-link";
import { ShipmentPanel } from "~/components/store/order/shipment-panel";
import { buttonVariants } from "~/components/ui/button";
import { findOrder } from "~/lib/orders/queries.server";
import { type OrderStatus, orderStatusLabels } from "~/lib/orders/status";
import { configContext, dbContext } from "~/lib/server/context.server";
import { requireUuid } from "~/lib/server/params.server";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/order";

/** Whoever has the link can open the order, so the ID must stay secret. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const orderId = requireUuid(params.orderId);
  const order = await findOrder(context.get(dbContext), orderId);
  if (!order) throw data(null, { status: 404 });
  const { storeUrl, doku } = context.get(configContext);
  return {
    order,
    link: `${storeUrl}/orders/${order.id}`,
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
    { title: `Order ${number} | Toko Online` },
    { name: "robots", content: "noindex" },
  ];
}

type StatusView = {
  icon: LucideIcon;
  /** What the status means for the shopper; unpaid orders have their own panel. */
  advice: string | null;
};

const statusViews: Record<OrderStatus, StatusView> = {
  pending_payment: { icon: ClockIcon, advice: null },
  paid: { icon: CheckIcon, advice: "We will prepare your order soon." },
  processing: { icon: PackageIcon, advice: "Your order is being packed." },
  shipped: {
    icon: TruckIcon,
    advice: "Your order has been handed to the courier.",
  },
  completed: { icon: CheckIcon, advice: "Thank you for shopping with us." },
  cancelled: {
    icon: XIcon,
    advice:
      "This order will not be sent. If you have already paid, you will get your money back.",
  },
  expired: {
    icon: XIcon,
    advice:
      "The time to pay is over. If you have already paid, you will get your money back.",
  },
  refunded: { icon: Undo2Icon, advice: "Your payment has been refunded." },
};

export default function Order({ loaderData }: Route.ComponentProps) {
  const { order, link, isPaymentOpen } = loaderData;
  const isUnpaid = order.status === "pending_payment";
  return (
    // Covers the space below the content, so the gray reaches the footer. Both
    // columns together are as wide as the header (7xl). On a phone the summary
    // comes second, so that paying does not take a long scroll.
    <div className="-mb-24 grid flex-1 max-lg:grid-rows-[auto_auto_1fr] lg:grid-cols-[calc(50%+4rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
      <div className={cn(leftColumn, "pt-12 pb-10 lg:pt-16 lg:pb-6")}>
        <StatusHeading order={order} />
        {order.trackingNumber && <ShipmentPanel order={order} />}
      </div>
      <div className="min-w-0 bg-muted lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <div className="flex w-full flex-col gap-8 px-4 py-12 md:px-8 lg:max-w-[36rem] lg:py-16 lg:pl-12">
          <OrderSummary order={order} />
          {isUnpaid && (
            <PaymentPanel order={order} isPaymentOpen={isPaymentOpen} />
          )}
        </div>
      </div>
      <div className={cn(leftColumn, "pt-10 pb-12 lg:pt-0 lg:pb-16")}>
        <OrderDetails order={order} />
        <SaveLink link={link} />
        <Link
          to="/products"
          className={cn(
            // "Pay now" is the main button while there is something to pay.
            buttonVariants({ variant: isUnpaid ? "outline" : "default" }),
            "h-11 self-end px-5",
            isUnpaid && "border-input",
          )}
        >
          Continue shopping
        </Link>
      </div>
    </div>
  );
}

const leftColumn =
  "flex w-full min-w-0 flex-col gap-6 px-4 md:px-8 lg:ml-auto lg:max-w-[44rem] lg:pr-12";

function StatusHeading({ order }: Pick<Route.ComponentProps["loaderData"], "order">) {
  const { icon: Icon, advice } = statusViews[order.status];
  return (
    <div className="flex items-start gap-4 lg:mb-4">
      <div className="flex size-14 shrink-0 items-center justify-center rounded-full border-2 border-foreground">
        <Icon className="size-6" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="wrap-anywhere">Order {order.orderNumber}</p>
        <div role="status" className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight font-stretch-expanded md:text-3xl">
            {orderStatusLabels[order.status]}
          </h1>
          {advice && <p>{advice}</p>}
        </div>
      </div>
    </div>
  );
}
