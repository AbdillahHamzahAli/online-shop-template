import { eq } from "drizzle-orm";
import { data } from "react-router";
import { order } from "~/db/schema";
import { configContext, dbContext } from "~/lib/server/context.server";
import { requireUuid } from "~/lib/server/params.server";
import { trackParcel } from "~/lib/shipping/tracking.server";
import type { Route } from "./+types/order-tracking";

/** Progress of a parcel as JSON. See `useTracking`. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const orderId = requireUuid(params.orderId);
  const [parcel] = await context
    .get(dbContext)
    .select({
      courier: order.courier,
      trackingNumber: order.trackingNumber,
      phone: order.phone,
    })
    .from(order)
    .where(eq(order.id, orderId));
  if (!parcel?.trackingNumber) throw data(null, { status: 404 });

  const { trackingNumber } = parcel;
  const tracking = await trackParcel(context.get(configContext), {
    ...parcel,
    trackingNumber,
  });
  return Response.json(tracking, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
