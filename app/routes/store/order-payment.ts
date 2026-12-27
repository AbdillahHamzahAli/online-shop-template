import { data, redirect } from "react-router";
import type { ActionResult } from "~/lib/form";
import { startPayment } from "~/lib/payments/start-payment.server";
import { configContext, dbContext } from "~/lib/server/context.server";
import { requireUuid } from "~/lib/server/params.server";
import { logRefusal } from "~/lib/server/log.server";
import type { Route } from "./+types/order-payment";

/** For whoever opens this address by hand or reloads it. */
export function loader({ params }: Route.LoaderArgs) {
  return redirect(`/orders/${requireUuid(params.orderId)}`);
}

/** Sends the shopper to the payment page. This never marks an order as paid. */
export async function action({
  params,
  context,
}: Route.ActionArgs): Promise<ActionResult | Response> {
  const orderId = requireUuid(params.orderId);
  const { doku, storeUrl } = context.get(configContext);
  if (!doku) {
    return logRefusal({
      ok: false,
      formError: "Payment is not open yet. Contact the store.",
    });
  }

  const db = context.get(dbContext);
  const result = await startPayment(db, { doku, storeUrl }, orderId);
  if (result.ok) return redirect(result.url);
  switch (result.reason) {
    case "missing":
      throw data(null, { status: 404 });
    case "closed":
      // The order page shows what happened to it.
      return redirect(`/orders/${orderId}`);
    case "timeUp":
      return logRefusal({ ok: false, formError: "The time to pay is over." });
    case "unavailable":
      return logRefusal({
        ok: false,
        formError:
          "The payment page cannot be opened yet. Try again in a moment.",
      });
  }
}
