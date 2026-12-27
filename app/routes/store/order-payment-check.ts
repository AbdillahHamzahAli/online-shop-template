import { data } from "react-router";
import { checkOrderPayment } from "~/lib/payments/check-payment.server";
import { configContext, dbContext } from "~/lib/server/context.server";
import { logError } from "~/lib/server/log.server";
import { requireUuid } from "~/lib/server/params.server";
import type { Route } from "./+types/order-payment-check";

export function loader() {
  throw data(null, { status: 404 });
}

/** The order page calls this while the shopper waits for the payment. */
export async function action({ params, context }: Route.ActionArgs) {
  const orderId = requireUuid(params.orderId);
  const { doku } = context.get(configContext);
  try {
    await checkOrderPayment(context.get(dbContext), doku, orderId);
  } catch (error) {
    // The page asks again, and so does the scheduled job.
    logError("The payment of an order could not be checked", {}, error);
  }
  return new Response(null, { status: 204 });
}
