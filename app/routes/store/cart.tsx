import { data, Link } from "react-router";
import { CartLine } from "~/components/store/cart/cart-line";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  addToCart,
  readCart,
  removeFromCart,
  setQuantity,
} from "~/lib/cart/cart.server";
import { readCartId, serializeCartId } from "~/lib/cart/cart-cookie.server";
import { cartActionSchema } from "~/lib/cart/cart-form.server";
import { keepPageWhenOffline } from "~/lib/connection";
import { configContext, dbContext } from "~/lib/context.server";
import { type ActionResult, parseForm } from "~/lib/form";
import { formatRupiah } from "~/lib/format";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/cart";

export async function loader({ request, context }: Route.LoaderArgs) {
  const cartId = await readCartId(request, context.get(configContext));
  return { cart: await readCart(context.get(dbContext), cartId) };
}

/** Changes the cart, for this page and for the product pages. */
export async function action({ request, context }: Route.ActionArgs) {
  const db = context.get(dbContext);
  const config = context.get(configContext);
  const cartId = await readCartId(request, config);
  const form = parseForm(cartActionSchema, await request.formData());
  if (!form.ok) {
    const [message] = Object.values(form.fieldErrors ?? {}).flat();
    return respond({ ok: false, formError: message ?? form.formError });
  }

  switch (form.data.intent) {
    case "add": {
      const added = await addToCart(db, cartId, form.data);
      if (!added.ok) return respond(added);
      // Also when the cart is not new, so that a used cart does not run out.
      const cookie = await serializeCartId(added.cartId, config);
      return respond({ ok: true }, { "Set-Cookie": cookie });
    }
    case "set-quantity":
      return respond(await setQuantity(db, cartId, form.data));
    case "remove":
      return respond(await removeFromCart(db, cartId, form.data.variantId));
  }
}

const respond = (result: ActionResult, headers?: HeadersInit) =>
  data(result, { headers });

export function clientAction({ serverAction }: Route.ClientActionArgs) {
  return keepPageWhenOffline(serverAction);
}

export function headers({ actionHeaders }: Route.HeadersArgs) {
  const headers = new Headers(actionHeaders);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

export function meta() {
  return [
    { title: "Keranjang | Toko Online" },
    { name: "robots", content: "noindex" },
  ];
}

export default function CartPage({ loaderData }: Route.ComponentProps) {
  const { lines, subtotal, isReady } = loaderData.cart;
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 pt-12 md:px-8 md:pt-16">
      <h1 className="text-4xl font-semibold tracking-tight font-stretch-expanded md:text-6xl">
        Keranjang
      </h1>
      {lines.length === 0 ? (
        <div className="flex flex-col items-start gap-6">
          <p>Keranjang Anda masih kosong.</p>
          <Link
            to="/produk"
            className={cn(buttonVariants({ size: "lg" }), "h-11 px-5")}
          >
            Lihat semua produk
          </Link>
        </div>
      ) : (
        <div className="grid items-start gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <ul className="border-t">
            {lines.map((line) => (
              <CartLine key={line.variantId} line={line} />
            ))}
          </ul>
          <section
            aria-label="Ringkasan"
            className="flex flex-col gap-4 lg:sticky lg:top-8"
          >
            <p
              role="status"
              className="flex items-baseline justify-between gap-4 text-xl font-semibold"
            >
              Subtotal <span>{formatRupiah(subtotal)}</span>
            </p>
            <p className="text-sm">
              Ongkos kirim dan voucher dihitung di langkah berikutnya.
            </p>
            {isReady ? (
              <Link
                to="/checkout"
                className={cn(buttonVariants(), "h-12 text-base")}
              >
                Lanjut ke checkout
              </Link>
            ) : (
              <>
                <Button disabled className="h-12 text-base">
                  Lanjut ke checkout
                </Button>
                <p className="text-sm">
                  Ada produk yang perlu diubah atau dihapus dulu.
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
