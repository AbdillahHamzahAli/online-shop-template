import { Combobox } from "@base-ui/react/combobox";
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import type { Destination } from "~/lib/shipping/rates.server";
import type { clientLoader } from "~/routes/store/checkout-destinations";

const MIN_LENGTH = 3;
/** Long enough to finish a word, because every search counts for the quota. */
const DEBOUNCE_MS = 600;

/** `search` is what found it. The server uses it to find the place again. */
export type ChosenDestination = Destination & { search: string };

type DestinationFieldProps = {
  value: ChosenDestination | null;
  onChange: (value: ChosenDestination | null) => void;
  error: string | undefined;
};

export function DestinationField(props: DestinationFieldProps) {
  const { value, onChange, error } = props;
  const [typed, setTyped] = useState("");
  const { load, data, state } = useFetcher<typeof clientLoader>();
  const search = typed.trim();
  const isLongEnough = search.length >= MIN_LENGTH;

  useEffect(() => {
    if (!isLongEnough) return;
    const timer = setTimeout(
      () => void load(`/checkout/destinations?${new URLSearchParams({ q: search })}`),
      DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [load, search, isLongEnough]);

  const isCurrent = state === "idle" && data?.ok && data.search === search;
  const items: ChosenDestination[] = isCurrent
    ? data.destinations.map((place) => ({ ...place, search: data.search }))
    : [];

  function describe(): string {
    if (!isLongEnough) {
      return "Type at least 3 characters of a subdistrict, district, or postal code.";
    }
    if (state === "idle" && data?.ok === false) return data.formError;
    if (!isCurrent) return "Searching…";
    return items.length === 0
      ? "Nothing found. Try the district name or the postal code."
      : "";
  }

  return (
    <Field data-invalid={error ? true : undefined}>
      <Combobox.Root
        items={items}
        filter={null}
        value={value}
        onValueChange={onChange}
        onInputValueChange={(text, { reason }) => {
          if (reason === "input-change") setTyped(text);
        }}
        itemToStringLabel={({ label }) => label}
        isItemEqualToValue={(a, b) => a.id === b.id}
      >
        <FieldLabel htmlFor="destination">Subdistrict (kelurahan) or postal code</FieldLabel>
        <Combobox.Input
          id="destination"
          placeholder="For example Kemang or 12730"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "destination-error" : undefined}
          render={<Input className="h-11 md:text-base" />}
        />
        <Combobox.Portal>
          <Combobox.Positioner sideOffset={4} className="store z-50 outline-none">
            <Combobox.Popup className="max-h-[min(20rem,var(--available-height))] w-(--anchor-width) overflow-y-auto rounded-lg border border-foreground bg-background text-foreground">
              <Combobox.Status className="px-3 py-3 text-sm empty:hidden">
                {describe()}
              </Combobox.Status>
              <Combobox.List>
                {(place: ChosenDestination) => (
                  <Combobox.Item
                    key={place.id}
                    value={place}
                    className="cursor-pointer px-3 py-3 text-sm outline-none select-none data-highlighted:bg-foreground data-highlighted:text-background"
                  >
                    {place.label}
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      <input type="hidden" name="destinationId" value={value?.id ?? ""} />
      <input type="hidden" name="destinationSearch" value={value?.search ?? ""} />
      <FieldError id="destination-error">{error}</FieldError>
    </Field>
  );
}
