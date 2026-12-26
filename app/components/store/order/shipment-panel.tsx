import { courierName } from "~/lib/orders/courier-name";
import type { OrderDetails } from "~/lib/orders/queries.server";
import { useTracking } from "~/lib/orders/use-tracking";
import type { Tracking } from "~/lib/shipping/tracking.server";

/** Courier, tracking number, and progress, on the page of a sent order. */
export function ShipmentPanel({ order }: { order: OrderDetails }) {
  const trackingNumber = order.trackingNumber ?? "";
  // The parcel of a completed order has arrived, so there is nothing to follow.
  const isOnItsWay = order.status === "shipped" && trackingNumber !== "";
  const tracking = useTracking({
    orderId: order.id,
    trackingNumber,
    enabled: isOnItsWay,
  });
  return (
    <section
      aria-labelledby="shipment-title"
      className="flex max-w-2xl flex-col gap-6"
    >
      <h2
        id="shipment-title"
        className="text-2xl font-semibold tracking-tight font-stretch-expanded"
      >
        Shipping
      </h2>
      <dl className="flex flex-wrap gap-x-12 gap-y-4">
        <div>
          <dt className="text-sm text-muted-foreground">Courier</dt>
          <dd>
            {courierName(order.courier)} {order.courierService}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm text-muted-foreground">Tracking number</dt>
          <dd className="font-semibold tabular-nums wrap-anywhere select-all">
            {trackingNumber}
          </dd>
        </div>
      </dl>
      {isOnItsWay && <Progress tracking={tracking} />}
    </section>
  );
}

function Progress({ tracking }: { tracking: Tracking | undefined }) {
  if (tracking?.state !== "found") {
    return (
      <p role="status" className="max-w-prose">
        {describeMissing(tracking)}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="font-semibold">
        {tracking.delivered
          ? "The parcel has been delivered."
          : "The parcel is on its way."}
      </p>
      <ol className="flex flex-col border-l border-foreground">
        {tracking.events.map((event, i) => (
          <li key={i} className="relative pb-6 pl-6 last:pb-0">
            <span
              aria-hidden="true"
              className={`absolute top-1.5 -left-1.5 size-3 border border-foreground ${i === 0 ? "bg-foreground" : "bg-background"}`}
            />
            <p className="wrap-anywhere">{event.description}</p>
            <p className="text-sm text-muted-foreground wrap-anywhere">
              {[event.time, event.place].filter(Boolean).join(", ")}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function describeMissing(tracking: Tracking | undefined): string {
  if (!tracking) return "Loading the parcel's progress...";
  return tracking.state === "notFound"
    ? "The courier has not recorded this parcel yet. This usually happens within 24 hours of sending."
    : "The parcel's progress cannot be loaded yet. Try again in a few minutes, or look up the tracking number on the courier's website.";
}
