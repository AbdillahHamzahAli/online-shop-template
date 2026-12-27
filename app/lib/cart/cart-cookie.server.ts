import { createCookie } from "react-router";
import { z } from "zod";
import type { Config } from "~/lib/server/config.server";

const cartId = z.guid();

/**
 * Holds the ID of a guest cart. Whoever has the ID can change the cart, so the
 * cookie is signed and scripts cannot read it.
 */
function cartCookie({ cookieSecret, storeUrl }: Config) {
  return createCookie("cart", {
    secrets: [cookieSecret],
    httpOnly: true,
    secure: storeUrl.startsWith("https:"),
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 24 * 60 * 60,
  });
}

/** The ID of the visitor's cart. The cart itself may be gone already. */
export async function readCartId(
  request: Request,
  config: Config,
): Promise<string | null> {
  const value = await cartCookie(config).parse(request.headers.get("Cookie"));
  return cartId.safeParse(value).data ?? null;
}

/** The value of a `Set-Cookie` header. */
export function serializeCartId(id: string, config: Config): Promise<string> {
  return cartCookie(config).serialize(id);
}
