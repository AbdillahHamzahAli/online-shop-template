import { useEffect, useEffectEvent, useState } from "react";
import { useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import type { clientAction } from "~/routes/store/checkout";

export type ChosenVoucher = { code: string; discount: number };

type VoucherFieldProps = {
  value: ChosenVoucher | null;
  onChange: (value: ChosenVoucher | null) => void;
  /** What is typed but not in use yet. */
  draft: string;
  onDraftChange: (draft: string) => void;
  /** Reads what is in the email field, for the limit per customer. */
  readEmail: () => string;
  /** Why the voucher was refused when placing the order. */
  error: string | undefined;
};

export function VoucherField(props: VoucherFieldProps) {
  const { value, onChange, draft, onDraftChange, readEmail, error } = props;
  const fetcher = useFetcher<typeof clientAction>();
  const { data, state } = fetcher;
  const isPending = state !== "idle";
  /** Whether the message below still belongs to what is typed. */
  const [isFresh, setIsFresh] = useState(false);

  const handleResult = useEffectEvent((result: typeof data) => {
    if (!result?.ok || !("voucher" in result) || !result.voucher) return;
    onChange(result.voucher);
    onDraftChange("");
    setIsFresh(false);
  });
  useEffect(() => handleResult(data), [data]);

  function check() {
    setIsFresh(true);
    void fetcher.submit(
      { intent: "check-voucher", voucherCode: draft, email: readEmail() },
      // Checking a voucher does not change anything on this page.
      { method: "post", action: "/checkout", defaultShouldRevalidate: false },
    );
  }

  if (value) {
    return (
      <div className="flex min-h-11 items-center justify-between gap-4">
        <input type="hidden" name="voucherCode" value={value.code} />
        <p role="status" className="min-w-0 wrap-anywhere">
          Voucher <span className="font-semibold">{value.code}</span> applied.
        </p>
        <Button
          variant="link"
          className="h-11 px-0 underline"
          onClick={() => onChange(null)}
        >
          Remove<span className="sr-only"> voucher</span>
        </Button>
      </div>
    );
  }

  const refusal =
    isFresh && !isPending && data?.ok === false
      ? (data.formError ?? data.fieldErrors?.voucherCode?.[0])
      : undefined;
  const message = refusal ?? (isFresh ? undefined : error);
  return (
    <Field data-invalid={message ? true : undefined}>
      <FieldLabel htmlFor="voucher">Voucher code (optional)</FieldLabel>
      <div className="flex gap-3">
        <Input
          id="voucher"
          value={draft}
          maxLength={30}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? "voucher-error" : undefined}
          onChange={(event) => {
            setIsFresh(false);
            onDraftChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            // Enter would place the order.
            event.preventDefault();
            if (draft.trim() && !isPending) check();
          }}
          className="h-11 uppercase md:text-base"
        />
        <Button
          variant="outline"
          disabled={isPending || !draft.trim()}
          onClick={check}
          className="h-11 border-input px-5"
        >
          {isPending ? "Checking…" : "Apply"}
        </Button>
      </div>
      <FieldError id="voucher-error">{message}</FieldError>
    </Field>
  );
}
