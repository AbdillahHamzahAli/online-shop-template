import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Form, useFetcher, useNavigation } from "react-router";
import { Costs } from "~/components/store/costs";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import type { Cart } from "~/lib/cart/cart.server";
import type { PlaceOrderResult } from "~/lib/checkout/place-order.server";
import { formatNumber, formatRupiah } from "~/lib/format";
import type { clientLoader as loadRates } from "~/routes/store/checkout-rates";
import { type ChosenDestination, DestinationField } from "./destination-field";
import { RateOptions, rateKey } from "./rate-options";
import { TextField } from "./text-field";
import { type ChosenVoucher, VoucherField } from "./voucher-field";

type CheckoutFormProps = {
  cart: Cart;
  orderId: string;
  /** Why the last attempt did not create an order. */
  failure: Extract<PlaceOrderResult, { ok: false }> | undefined;
};

export function CheckoutForm(props: CheckoutFormProps) {
  const { cart, failure } = props;
  // Kept while the page is open, so that trying again after a lost answer
  // finds the order that may already exist.
  const [orderId] = useState(props.orderId);
  const [destination, setDestination] = useState<ChosenDestination | null>(null);
  const [chosenKey, setChosenKey] = useState("");
  const [voucher, setVoucher] = useState<ChosenVoucher | null>(null);
  const [voucherDraft, setVoucherDraft] = useState("");
  const [hasUnusedVoucher, setHasUnusedVoucher] = useState(false);
  const ratesFetcher = useFetcher<typeof loadRates>();
  const isPending = useNavigation().state !== "idle";
  const formRef = useRef<HTMLFormElement>(null);

  const errors = isPending ? {} : (failure?.fieldErrors ?? {});
  const answer = ratesFetcher.data;
  const rates =
    answer?.ok && answer.destinationId === destination?.id ? answer.rates : [];
  const rate = rates.find((candidate) => rateKey(candidate) === chosenKey);
  const discount = voucher?.discount ?? 0;
  const total = rate && cart.subtotal - discount + rate.cost;

  const handleFailure = useEffectEvent((result: typeof failure) => {
    if (!result) return;
    if (result.voucher !== undefined) setVoucher(result.voucher);
    if (result.fieldErrors?.voucherCode && voucher) {
      setVoucherDraft(voucher.code);
      setVoucher(null);
    }
  });
  useEffect(() => handleFailure(failure), [failure]);
  // The messages appear once nothing is pending anymore.
  useEffect(() => {
    if (!failure || isPending) return;
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-error]')
      ?.focus();
  }, [failure, isPending]);

  const loadRatesFor = (id: number) =>
    void ratesFetcher.load(`/checkout/ongkir?tujuan=${id}`);

  return (
    <Form
      ref={formRef}
      method="post"
      // The messages of the browser would be in the language of the browser.
      noValidate
      onSubmit={(event) => {
        const isUnused = voucherDraft.trim() !== "";
        setHasUnusedVoucher(isUnused);
        if (isPending || isUnused) event.preventDefault();
      }}
      className="grid items-start gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_24rem]"
    >
      <input type="hidden" name="intent" value="place-order" />
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="expectedTotal" value={total ?? ""} />
      <div className="flex min-w-0 flex-col gap-12">
        <Section title="Kontak">
          <TextField
            name="email"
            label="Email"
            type="email"
            autoComplete="email"
            maxLength={128}
            errors={errors}
          />
          <TextField
            name="phone"
            label="Nomor HP"
            type="tel"
            autoComplete="tel"
            maxLength={20}
            errors={errors}
          />
        </Section>
        <Section title="Alamat pengiriman">
          <TextField
            name="recipientName"
            label="Nama penerima"
            autoComplete="name"
            maxLength={100}
            errors={errors}
          />
          <DestinationField
            value={destination}
            onChange={(place) => {
              setDestination(place);
              if (place) loadRatesFor(place.id);
            }}
            error={
              errors.destinationId?.[0] ?? errors.destinationSearch?.[0]
            }
          />
          <TextField
            name="street"
            label="Jalan, nomor rumah, RT/RW"
            autoComplete="street-address"
            maxLength={300}
            isLong
            errors={errors}
          />
        </Section>
        <Section title="Pengiriman">
          {rates.length > 0 ? (
            <RateOptions
              rates={rates}
              chosen={rate}
              onChange={setChosenKey}
              error={errors.rate?.[0]}
            />
          ) : (
            <div role="status" className="flex flex-col items-start gap-3">
              {!destination && <p>Pilih kelurahan dulu untuk melihat ongkos kirim.</p>}
              {destination && ratesFetcher.state !== "idle" && (
                <p>Menghitung ongkos kirim…</p>
              )}
              {destination &&
                ratesFetcher.state === "idle" &&
                answer?.ok === false && (
                  <>
                    <p>{answer.formError}</p>
                    <Button
                      variant="outline"
                      className="h-11 border-input px-5"
                      onClick={() => loadRatesFor(destination.id)}
                    >
                      Coba lagi
                    </Button>
                  </>
                )}
              {destination && <FieldError>{errors.rate?.[0]}</FieldError>}
            </div>
          )}
          <TextField
            name="note"
            label="Catatan (opsional)"
            autoComplete="off"
            maxLength={300}
            isLong
            errors={errors}
          />
        </Section>
      </div>

      <section
        aria-label="Ringkasan pesanan"
        className="flex flex-col gap-6 lg:sticky lg:top-8"
      >
        <h2 className="text-2xl font-semibold tracking-tight font-stretch-expanded">
          Ringkasan
        </h2>
        <ul className="flex flex-col gap-3 border-y py-4 text-sm">
          {cart.lines.map((line) => (
            <li key={line.variantId} className="flex justify-between gap-6">
              <span className="min-w-0 wrap-anywhere">
                {[line.name, ...line.optionValues].join(" / ")} ×{" "}
                {formatNumber(line.quantity)}
              </span>
              <span>{formatRupiah(line.price * line.quantity)}</span>
            </li>
          ))}
        </ul>
        <VoucherField
          value={voucher}
          onChange={setVoucher}
          draft={voucherDraft}
          onDraftChange={(draft) => {
            setVoucherDraft(draft);
            setHasUnusedVoucher(false);
          }}
          readEmail={() =>
            String(new FormData(formRef.current!).get("email") ?? "")
          }
          error={
            hasUnusedVoucher
              ? "Tekan Pakai untuk memakai voucher ini, atau kosongkan."
              : errors.voucherCode?.[0]
          }
        />
        <Costs
          subtotal={cart.subtotal}
          discount={discount}
          voucherCode={voucher?.code ?? null}
          shippingCost={rate?.cost ?? null}
        />
        {!isPending && failure?.formError && (
          <p
            role="alert"
            tabIndex={-1}
            data-form-error
            className="border-l-2 border-destructive pl-3 text-destructive outline-none"
          >
            {failure.formError}
          </p>
        )}
        <Button type="submit" disabled={isPending} className="h-12 text-base">
          {isPending ? "Membuat pesanan…" : "Buat pesanan"}
        </Button>
        <p className="text-sm">
          Pembayaran dilakukan setelah pesanan dibuat. Stok disimpan untuk Anda
          selama 24 jam.
        </p>
      </section>
    </Form>
  );
}

function Section(props: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-2xl font-semibold tracking-tight font-stretch-expanded">
        {props.title}
      </h2>
      {props.children}
    </section>
  );
}
