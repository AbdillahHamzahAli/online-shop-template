import { useId } from "react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import type { AdminVariant } from "~/lib/catalog/variants.server";
import { formatNumber } from "./format-number";
import { TextField } from "./text-field";
import { useActionFetcher } from "./use-action-fetcher";

type VariantFormProps = {
  optionNames: string[];
  /** The variant to edit. Without it, the form creates one. */
  variant?: AdminVariant;
  /** Gives a new variant its starting price and weight. */
  similarTo?: AdminVariant;
  onSuccess?: () => void;
};

export function VariantForm({
  optionNames,
  variant,
  similarTo,
  onSuccess,
}: VariantFormProps) {
  const { Form, pending, formError, fieldErrors } = useActionFetcher(onSuccess);
  const activeId = useId();
  const initial = variant ?? similarTo;
  const activeError = fieldErrors.isActive?.[0];
  return (
    <Form method="post">
      <input
        type="hidden"
        name="intent"
        value={variant ? "update" : "create"}
      />
      {variant && <input type="hidden" name="variantId" value={variant.id} />}
      <FieldGroup>
        {optionNames.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="grid gap-4 sm:grid-cols-2">
              {optionNames.map((name) => (
                <div key={name}>
                  <input type="hidden" name="optionNames[]" value={name} />
                  <TextField
                    label={name}
                    name="optionValues[]"
                    defaultValue={variant?.options[name]}
                    required
                  />
                </div>
              ))}
            </div>
            <FieldError>{fieldErrors.optionValues?.[0]}</FieldError>
          </div>
        )}
        <TextField
          label="SKU"
          name="sku"
          description="Your own unique code for this item."
          defaultValue={variant?.sku}
          errors={fieldErrors.sku}
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Price (Rp)"
            name="price"
            inputMode="numeric"
            placeholder="150.000"
            defaultValue={initial && formatNumber(initial.price)}
            errors={fieldErrors.price}
            required
          />
          <TextField
            label="Strikethrough price (Rp)"
            name="compareAtPrice"
            inputMode="numeric"
            description="Optional. The price before a discount."
            defaultValue={
              initial?.compareAtPrice
                ? formatNumber(initial.compareAtPrice)
                : undefined
            }
            errors={fieldErrors.compareAtPrice}
          />
          <TextField
            label="Weight (grams)"
            name="weightGrams"
            inputMode="numeric"
            placeholder="250"
            defaultValue={initial && formatNumber(initial.weightGrams)}
            errors={fieldErrors.weightGrams}
            required
          />
          {!variant && (
            <TextField
              label="Stock"
              name="stock"
              inputMode="numeric"
              defaultValue="0"
              errors={fieldErrors.stock}
              required
            />
          )}
        </div>
        <Field orientation="horizontal" data-invalid={!!activeError}>
          <Checkbox
            id={activeId}
            name="isActive"
            defaultChecked={variant?.isActive ?? true}
            aria-invalid={!!activeError}
            aria-describedby={`${activeId}-description ${activeId}-error`}
          />
          <FieldContent>
            <FieldLabel htmlFor={activeId}>Active</FieldLabel>
            <FieldDescription id={`${activeId}-description`}>
              Shoppers can only buy active items.
            </FieldDescription>
            <FieldError id={`${activeId}-error`}>{activeError}</FieldError>
          </FieldContent>
        </Field>
        <FieldError>{formError}</FieldError>
        <Button
          type="submit"
          disabled={pending}
          className="max-md:h-11 sm:self-start"
        >
          {pending ? "Saving..." : "Save"}
        </Button>
      </FieldGroup>
    </Form>
  );
}
