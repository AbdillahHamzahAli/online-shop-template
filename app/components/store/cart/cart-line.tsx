import { useState } from "react";
import { Link, useFetcher } from "react-router";
import { ProductPhoto } from "~/components/store/product-photo";
import { QuantityField } from "~/components/store/quantity-field";
import { Button } from "~/components/ui/button";
import type { CartLine as Line } from "~/lib/cart/cart.server";
import { formatNumber, formatRupiah } from "~/lib/format";
import type { action } from "~/routes/store/cart";

export function CartLine({ line }: { line: Line }) {
  const { variantId, name, optionValues, price, seenPrice, problem } = line;
  const fetcher = useFetcher<typeof action>();
  /** What the shopper is typing; undefined when they are not. */
  const [draft, setDraft] = useState<number | null>();
  const submitted = Number(fetcher.formData?.get("quantity")) || undefined;
  const quantity = submitted ?? line.quantity;
  const isRemoving = fetcher.formData?.get("intent") === "remove";
  const canBuy = problem === null || problem === "tooMany";

  const send = (values: Record<string, string | number>) =>
    fetcher.submit(
      { variantId, ...values },
      { method: "post", action: "/keranjang" },
    );
  const saveQuantity = (value: number | null) => {
    setDraft(undefined);
    if (value !== null && value !== quantity) {
      void send({ intent: "set-quantity", quantity: value });
    }
  };

  return (
    <li
      aria-busy={isRemoving}
      className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-4 gap-y-4 border-b py-6 transition-opacity aria-busy:opacity-50 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-x-6"
    >
      <ProductPhoto image={line.image && { ...line.image, alt: "" }} />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="font-semibold wrap-anywhere">
            {problem === "unavailable" ? (
              name
            ) : (
              <Link
                to={{
                  pathname: `/produk/${line.slug}`,
                  search: new URLSearchParams({ varian: line.sku }).toString(),
                }}
                className="underline-offset-4 hover:underline"
              >
                {name}
              </Link>
            )}
          </h2>
          {canBuy && (
            <p className="font-semibold">{formatRupiah(price * quantity)}</p>
          )}
        </div>
        <p className="text-sm">
          {[...optionValues, formatRupiah(price)].join(" / ")}
        </p>
        {canBuy && price !== seenPrice && (
          <Notice>
            Harganya {price > seenPrice ? "naik" : "turun"} dari{" "}
            {formatRupiah(seenPrice)} menjadi {formatRupiah(price)}.
          </Notice>
        )}
        {problem === "unavailable" && (
          <Notice>Produk ini tidak dijual lagi. Hapus untuk melanjutkan.</Notice>
        )}
        {problem === "soldOut" && (
          <Notice>Stoknya habis. Hapus produk ini untuk melanjutkan.</Notice>
        )}
        {problem === "tooMany" && (
          <Notice>
            Stoknya tinggal {formatNumber(line.stock)}. Kurangi jumlahnya untuk
            melanjutkan.
          </Notice>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {canBuy && (
            <QuantityField
              label={`Jumlah ${name}`}
              value={draft === undefined ? quantity : draft}
              // More than the stock would be lowered without the shopper asking.
              max={Math.max(line.stock, quantity)}
              onChange={setDraft}
              onCommit={saveQuantity}
            />
          )}
          {problem === "tooMany" && (
            <Button
              variant="outline"
              className="h-11 px-4"
              onClick={() => saveQuantity(line.stock)}
            >
              Ubah menjadi {formatNumber(line.stock)}
            </Button>
          )}
          <Button
            variant="link"
            className="h-11 px-0 underline"
            disabled={isRemoving}
            onClick={() => void send({ intent: "remove" })}
          >
            Hapus<span className="sr-only"> {name}</span>
          </Button>
        </div>
        <p role="alert" className="text-sm text-destructive empty:hidden">
          {fetcher.state === "idle" &&
            fetcher.data?.ok === false &&
            fetcher.data.formError}
        </p>
      </div>
    </li>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="border-l-2 border-foreground pl-3 text-sm">{children}</p>
  );
}
