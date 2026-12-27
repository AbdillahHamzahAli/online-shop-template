import { readCart } from "~/lib/cart/cart.server";
import { readCartId } from "~/lib/cart/cart-cookie.server";
import { keepPageWhenOffline } from "~/lib/connection";
import { configContext, dbContext } from "~/lib/server/context.server";
import { findRates } from "~/lib/shipping/rates.server";
import type { Route } from "./+types/checkout-rates";

const notServed = {
  ok: false as const,
  formError: "No courier delivers to this address yet.",
};

/** `/checkout/rates?destination=17473`: what it costs to send the cart there. */
export async function loader({ request, url, context }: Route.LoaderArgs) {
  const config = context.get(configContext);
  const destinationId = Number(url.searchParams.get("destination"));
  const cartId = await readCartId(request, config);
  const { weightGrams } = await readCart(context.get(dbContext), cartId);
  if (
    !config.rajaOngkir ||
    weightGrams === 0 ||
    !Number.isInteger(destinationId) ||
    destinationId <= 0
  ) {
    return notServed;
  }

  const found = await findRates(config.rajaOngkir, {
    destinationId,
    weightGrams,
  });
  if (found.ok && found.data.length > 0) {
    return { ok: true as const, destinationId, rates: found.data };
  }
  if (found.ok || found.reason === "notFound") return notServed;
  return {
    ok: false as const,
    formError: "Shipping costs could not be calculated. Try again in a few moments.",
  };
}

export function clientLoader({ serverLoader }: Route.ClientLoaderArgs) {
  return keepPageWhenOffline(serverLoader);
}
