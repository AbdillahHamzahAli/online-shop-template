import { data, redirect } from "react-router";
import { configContext, dbContext } from "~/lib/context.server";
import type { ActionResult } from "~/lib/form";
import { requireUuid } from "~/lib/params.server";
import { startPayment } from "~/lib/payments/start-payment.server";
import type { Route } from "./+types/order-payment";

/** For whoever opens this address by hand or reloads it. */
export function loader({ params }: Route.LoaderArgs) {
  return redirect(`/pesanan/${requireUuid(params.orderId)}`);
}

/** Sends the shopper to the payment page. This never marks an order as paid. */
export async function action({
  params,
  context,
}: Route.ActionArgs): Promise<ActionResult | Response> {
  const orderId = requireUuid(params.orderId);
  const { doku, storeUrl } = context.get(configContext);
  if (!doku) {
    return { ok: false, formError: "Pembayaran belum dibuka. Hubungi toko." };
  }

  const db = context.get(dbContext);
  const result = await startPayment(db, { doku, storeUrl }, orderId);
  if (result.ok) return redirect(result.url);
  switch (result.reason) {
    case "missing":
      throw data(null, { status: 404 });
    case "closed":
      // The order page shows what happened to it.
      return redirect(`/pesanan/${orderId}`);
    case "timeUp":
      return { ok: false, formError: "Batas waktu pembayaran sudah lewat." };
    case "unavailable":
      return {
        ok: false,
        formError:
          "Halaman pembayaran belum bisa dibuka. Coba lagi sebentar lagi.",
      };
  }
}
