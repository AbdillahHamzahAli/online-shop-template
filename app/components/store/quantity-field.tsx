import { NumberField } from "@base-ui/react/number-field";
import { MinusIcon, PlusIcon } from "lucide-react";
import { cn } from "~/lib/utils";

type QuantityFieldProps = {
  value: number | null;
  max: number;
  /** Says what is counted, for screen readers. */
  label: string;
  onChange: (value: number | null) => void;
  /** When the shopper is done: after a button, Enter, or leaving the field. */
  onCommit?: (value: number | null) => void;
  className?: string;
};

const button =
  "flex size-11 shrink-0 items-center justify-center outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring data-disabled:text-muted-foreground data-disabled:opacity-50";

export function QuantityField(props: QuantityFieldProps) {
  const { value, max, label, onChange, onCommit, className } = props;
  return (
    <NumberField.Root
      value={value}
      min={1}
      max={max}
      locale="id-ID"
      onValueChange={onChange}
      onValueCommitted={onCommit}
      className={cn("w-fit", className)}
    >
      <NumberField.Group className="flex rounded-lg border border-input">
        <NumberField.Decrement aria-label="Decrease" className={button}>
          <MinusIcon className="size-4" aria-hidden="true" />
        </NumberField.Decrement>
        <NumberField.Input
          aria-label={label}
          onKeyDown={(event) => {
            // Leaving the field is what commits a typed value.
            if (onCommit && event.key === "Enter") event.currentTarget.blur();
          }}
          className="h-11 w-12 bg-transparent text-center text-base outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        />
        <NumberField.Increment aria-label="Increase" className={button}>
          <PlusIcon className="size-4" aria-hidden="true" />
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  );
}
