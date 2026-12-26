import { Link, redirect } from "react-router";
import { CheckoutForm } from "~/components/store/checkout/checkout-form";
import { buttonVariants } from "~/components/ui/button";
import { readCart } from "~/lib/cart/cart.server";
import { readCartId } from "~/lib/cart/cart-cookie.server";
import { checkoutActionSchema } from "~/lib/checkout/checkout-form.server";
import { placeOrder } from "~/lib/checkout/place-order.server";
import { keepPageWhenOffline } from "~/lib/connection";
import { configContext, dbContext } from "~/lib/context.server";
import { parseForm } from "~/lib/form";
import { cn } from "~/lib/utils";
import { checkVoucher } from "~/lib/vouchers/apply-voucher.server";
import type { Route } from "./+types/checkout";

export async function loader({ request, context }: Route.LoaderArgs) {
  const config = context.get(configContext);
  if (!config.rajaOngkir) return { isOpen: false as const };
  const cartId = await readCartId(request, config);
  const cart = await readCart(context.get(dbContext), cartId);
  // The cart page says what is wrong with it.
  if (!cart.isReady) throw redirect("/keranjang");
  return { isOpen: true as const, cart, orderId: crypto.randomUUID() };
}

export async function action({ request, context }: Route.ActionArgs) {
  const db = context.get(dbContext);
  const config = context.get(configContext);
  const form = parseForm(checkoutActionSchema, await request.formData());
  if (!form.ok) return form;
  if (!config.rajaOngkir) {
    return { ok: false as const, formError: "Checkout sedang tutup." };
  }

  const cartId = await readCartId(request, config);
  if (form.data.intent === "check-voucher") {
    const { voucherCode, email } = form.data;
    const { subtotal } = await readCart(db, cartId);
    const result = await checkVoucher(db, { code: voucherCode, subtotal, email });
    if (!result.ok) return { ok: false as const, formError: result.message };
    const { code, discount } = result;
    return { ok: true as const, voucher: { code, discount } };
  }

  const placed = await placeOrder(db, config.rajaOngkir, cartId, form.data);
  if (!placed.ok) return placed;
  throw redirect(`/pesanan/${placed.orderId}`);
}

export function clientAction({ serverAction }: Route.ClientActionArgs) {
  return keepPageWhenOffline(serverAction);
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export function meta() {
  return [
    { title: "Checkout | Toko Online" },
    { name: "robots", content: "noindex" },
  ];
}

export default function Checkout(props: Route.ComponentProps) {
  const { loaderData, actionData } = props;
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 pt-12 md:px-8 md:pt-16">
      <h1 className="text-4xl font-semibold tracking-tight font-stretch-expanded md:text-6xl">
        {loaderData.isOpen ? "Checkout" : "Checkout sedang tutup"}
      </h1>
      {loaderData.isOpen ? (
        <CheckoutForm
          cart={loaderData.cart}
          orderId={loaderData.orderId}
          failure={actionData?.ok === false ? actionData : undefined}
        />
      ) : (
        <div className="flex flex-col items-start gap-6">
          <p className="max-w-prose">
            Kami belum bisa menerima pesanan karena ongkos kirim sedang tidak
            bisa dihitung. Isi keranjang Anda tetap tersimpan.
          </p>
          <Link
            to="/keranjang"
            className={cn(buttonVariants({ size: "lg" }), "h-11 px-5")}
          >
            Kembali ke keranjang
          </Link>
        </div>
      )}
    </div>
  );
}
