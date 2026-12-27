import { countCartUnits } from "~/lib/cart/cart.server";
import { readCartId } from "~/lib/cart/cart-cookie.server";
import { keepPageWhenOffline } from "~/lib/connection";
import { configContext, dbContext } from "~/lib/server/context.server";
import { searchDestinations } from "~/lib/shipping/rates.server";
import type { Route } from "./+types/checkout-destinations";

const MIN_LENGTH = 3;

/** `/checkout/destinations?q=kemang`: subdistricts to send an order to. */
export async function loader({ request, url, context }: Route.LoaderArgs) {
  const config = context.get(configContext);
  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  // Only shoppers with something to order may use up the quota.
  const cartId = await readCartId(request, config);
  const units = await countCartUnits(context.get(dbContext), cartId);
  if (!config.rajaOngkir || units === 0 || search.length < MIN_LENGTH) {
    return { ok: true as const, search, destinations: [] };
  }

  const found = await searchDestinations(config.rajaOngkir, search);
  if (found.ok || found.reason === "notFound") {
    return {
      ok: true as const,
      search,
      destinations: found.ok ? found.data : [],
    };
  }
  return {
    ok: false as const,
    formError: "The search is not working. Try again in a few moments.",
  };
}

export function clientLoader({ serverLoader }: Route.ClientLoaderArgs) {
  return keepPageWhenOffline(serverLoader);
}

/** Places do not change while someone fills in a form. */
export function shouldRevalidate() {
  return false;
}
