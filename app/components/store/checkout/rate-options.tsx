import { FieldError } from "~/components/ui/field";
import { formatRupiah } from "~/lib/format";
import type { Rate } from "~/lib/shipping/rates.server";

/** The value of the form field, e.g. "jne:REG". */
export const rateKey = ({ courier, service }: Rate) => `${courier}:${service}`;

function describeDays(days: string | null): string | null {
  if (days === null) return null;
  if (days === "0") return "arrives the same day";
  return `about ${days} ${days === "1" ? "day" : "days"}`;
}

type RateOptionsProps = {
  rates: Rate[];
  chosen: Rate | undefined;
  onChange: (key: string) => void;
  error: string | undefined;
};

export function RateOptions(props: RateOptionsProps) {
  const { rates, chosen, onChange, error } = props;
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">Shipping</legend>
      <div className="flex flex-col">
        {rates.map((rate) => (
          <label
            key={rateKey(rate)}
            className="-mt-px flex min-h-16 cursor-pointer items-center gap-4 border border-input px-4 py-3 outline-offset-2 first:rounded-t-lg last:rounded-b-lg hover:border-foreground has-checked:z-1 has-checked:border-foreground has-checked:bg-foreground has-checked:text-background has-focus-visible:z-1 has-focus-visible:outline-2 has-focus-visible:outline-ring"
          >
            <input
              type="radio"
              name="rate"
              value={rateKey(rate)}
              checked={rate === chosen}
              onChange={() => onChange(rateKey(rate))}
              aria-invalid={error ? true : undefined}
              className="sr-only"
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold wrap-anywhere">
                {rate.courier.toUpperCase()} {rate.service}
              </span>
              <span className="text-sm">
                {[rate.description, describeDays(rate.days)]
                  .filter(Boolean)
                  .join(", ")}
              </span>
            </span>
            <span className="font-semibold">{formatRupiah(rate.cost)}</span>
          </label>
        ))}
      </div>
      <FieldError>{error}</FieldError>
    </fieldset>
  );
}
