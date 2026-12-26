import { useEffect, useEffectEvent } from "react";
import { useFetcher, useRevalidator } from "react-router";
import { Button } from "~/components/ui/button";
import type { ActionResult } from "~/lib/form";
import { formatRupiah } from "~/lib/format";
import type { OrderDetails } from "~/lib/orders/queries.server";
import { formatWib } from "~/lib/payments/wib";

const REFRESH_MS = 10_000;
const MAX_REFRESHES = 60;
/** Every third refresh also makes the server ask DOKU. */
const REFRESHES_PER_CHECK = 3;

type PaymentPanelProps = {
  order: OrderDetails;
  /** False while the store has no DOKU keys. */
  isPaymentOpen?: boolean;
};

/** How to pay, on the page of an order that is not paid yet. */
export function PaymentPanel({
  order,
  isPaymentOpen = true,
}: PaymentPanelProps) {
  const fetcher = useFetcher<ActionResult>();
  const error = fetcher.data?.ok === false && fetcher.data.formError;
  const isTimeUp = order.expiresAt.getTime() <= Date.now();
  useOrderRefresh(order.id);

  return (
    <section
      aria-labelledby="payment-title"
      className="flex max-w-prose flex-col items-start gap-4 border border-foreground p-5 md:p-8"
    >
      <h2
        id="payment-title"
        className="text-2xl font-semibold tracking-tight font-stretch-expanded"
      >
        Pembayaran
      </h2>
      {isTimeUp ? (
        <p>
          Batas waktu pembayaran sudah lewat. Jika Anda sudah membayar, status
          pesanan ini segera diperbarui.
        </p>
      ) : !isPaymentOpen ? (
        <p>Pembayaran belum dibuka. Hubungi toko untuk membayar pesanan ini.</p>
      ) : (
        <>
          <p>
            Bayar <strong>{formatRupiah(order.total)}</strong> sebelum{" "}
            <time dateTime={order.expiresAt.toISOString()}>
              {formatWib(order.expiresAt)}
            </time>
            . Setelah itu pesanan dibatalkan otomatis.
          </p>
          <fetcher.Form method="post" action={`/pesanan/${order.id}/bayar`}>
            <Button
              type="submit"
              size="lg"
              className="h-11 px-5"
              disabled={fetcher.state !== "idle"}
            >
              {fetcher.state === "idle"
                ? "Bayar sekarang"
                : "Membuka pembayaran..."}
            </Button>
          </fetcher.Form>
          {error && (
            <p role="alert" className="font-semibold">
              {error}
            </p>
          )}
          <p className="text-sm">
            Sudah membayar? Status di halaman ini berubah sendiri setelah
            pembayaran kami terima.
          </p>
        </>
      )}
    </section>
  );
}

/**
 * DOKU reports a payment to the server, often just after the shopper is back
 * here. So load the order again now and then while the page is being looked at.
 * In case the report is late or lost, the server also asks DOKU itself.
 */
function useOrderRefresh(orderId: string) {
  const { revalidate, state } = useRevalidator();
  const refresh = useEffectEvent(async (withCheck: boolean) => {
    if (document.visibilityState !== "visible" || state !== "idle") return;
    if (withCheck) {
      // Not a fetcher: one that fails replaces the page with an error.
      await fetch(`/pesanan/${orderId}/cek-bayar`, { method: "POST" }).catch(
        () => {},
      );
    }
    void revalidate();
  });
  useEffect(() => {
    let refreshes = 0;
    void refresh(true);
    const timer = setInterval(() => {
      if (++refreshes > MAX_REFRESHES) clearInterval(timer);
      else void refresh(refreshes % REFRESHES_PER_CHECK === 0);
    }, REFRESH_MS);
    const onVisible = () => void refresh(true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
}
