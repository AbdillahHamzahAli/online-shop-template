import { useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { possibleActions } from "~/lib/orders/actions";
import type { AdminOrder } from "~/lib/orders/admin-orders.server";
import { courierName } from "~/lib/orders/courier-name";
import { useTracking } from "~/lib/orders/use-tracking";
import { CopyButton } from "./copy-button";
import { FormDialog } from "./form-dialog";
import { TrackingForm } from "./order-actions";

export function AddressCard({ order }: { order: AdminOrder }) {
  // The way it is written on a label.
  const address = [
    order.recipientName,
    order.phone,
    order.street,
    `${order.subdistrict}, ${order.district}`,
    `${order.city}, ${order.province} ${order.postalCode}`,
  ].join("\n");
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Ship to</h2>
        </CardTitle>
        <CardAction>
          <CopyButton text={address} what="address" />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <address className="whitespace-pre-line not-italic wrap-anywhere">
          {address}
        </address>
        {order.note && (
          <div>
            <h3 className="font-medium">Note from the shopper</h3>
            <p className="whitespace-pre-line wrap-anywhere">{order.note}</p>
          </div>
        )}
        <a
          href={`mailto:${order.customerEmail}`}
          className="underline underline-offset-4 wrap-anywhere"
        >
          {order.customerEmail}
        </a>
      </CardContent>
    </Card>
  );
}

export function ShipmentCard({ order }: { order: AdminOrder }) {
  const { trackingNumber } = order;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Shipment</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-4">
        <p>
          {courierName(order.courier)} {order.courierService}
        </p>
        {trackingNumber && (
          <>
            <div className="flex w-full items-center justify-between gap-4">
              <p className="min-w-0 font-medium tabular-nums wrap-anywhere">
                {trackingNumber}
              </p>
              <CopyButton text={trackingNumber} what="tracking number" />
            </div>
            {possibleActions(order.status).correctTracking && (
              <FormDialog
                title="Correct the tracking number"
                trigger={
                  <Button variant="outline" className="max-md:h-11">
                    Correct number
                  </Button>
                }
              >
                {(close) => (
                  <TrackingForm
                    order={order}
                    intent="correct-tracking"
                    onSuccess={close}
                  />
                )}
              </FormDialog>
            )}
            <Progress
              // Another number is another parcel.
              key={trackingNumber}
              orderId={order.id}
              trackingNumber={trackingNumber}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

type ProgressProps = { orderId: string; trackingNumber: string };

/** Only asked for on demand, because the number of requests is limited. */
function Progress(props: ProgressProps) {
  const [enabled, setEnabled] = useState(false);
  const tracking = useTracking({ ...props, enabled });
  if (!enabled) {
    return (
      <Button
        variant="outline"
        className="max-md:h-11"
        onClick={() => setEnabled(true)}
      >
        Track parcel
      </Button>
    );
  }
  return (
    <div role="status" className="wrap-anywhere">
      {!tracking && "Asking the courier..."}
      {tracking?.state === "notFound" &&
        "The courier does not know this number yet. That can take a day. If it stays this way, check the number."}
      {tracking?.state === "unavailable" &&
        "The courier did not answer. Try again in a few minutes."}
      {tracking?.state === "found" && (
        <>
          <p className="font-medium">
            {tracking.delivered ? "Delivered" : tracking.status || "On its way"}
          </p>
          {tracking.events[0] && (
            <p className="text-muted-foreground">
              {[
                tracking.events[0].time,
                tracking.events[0].place,
                tracking.events[0].description,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          )}
        </>
      )}
    </div>
  );
}
