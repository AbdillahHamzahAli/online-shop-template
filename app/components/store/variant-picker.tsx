import type { StoreProduct } from "~/lib/catalog/storefront.server";
import { chooseOption, optionValues } from "~/lib/catalog/variant-choice";

type Variant = StoreProduct["variants"][number];

type VariantPickerProps = {
  optionNames: string[];
  variants: Variant[];
  current: Variant;
  onChange: (variant: Variant) => void;
};

export function VariantPicker(props: VariantPickerProps) {
  const { optionNames, variants, current, onChange } = props;
  return optionNames.map((name) => (
    <fieldset key={name}>
      <legend className="mb-3 text-sm">
        {name}: <span className="font-semibold">{current.options[name]}</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {optionValues(variants, name).map((value) => {
          const target = chooseOption(variants, current, name, value);
          const isSoldOut = target.stock === 0;
          return (
            <label
              key={value}
              className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-input px-4 text-sm outline-offset-2 hover:border-foreground has-checked:border-foreground has-checked:bg-foreground has-checked:text-background has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <input
                type="radio"
                name={name}
                value={value}
                checked={current.options[name] === value}
                onChange={() => onChange(target)}
                className="sr-only"
              />
              <span className={isSoldOut ? "line-through" : undefined}>
                {value}
              </span>
              {isSoldOut && <span className="sr-only">, sold out</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  ));
}
