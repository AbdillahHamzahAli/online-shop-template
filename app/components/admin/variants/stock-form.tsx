import { MinusIcon, PlusIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import type { AdminVariant } from "~/lib/catalog/variants.server";
import { formatNumber } from "./format-number";
import { TextField } from "./text-field";
import { useActionFetcher } from "./use-action-fetcher";

type StockFormProps = { variant: AdminVariant; onSuccess: () => void };

export function StockForm({ variant, onSuccess }: StockFormProps) {
  const { Form, pending, formError, fieldErrors } = useActionFetcher(onSuccess);
  return (
    <Form method="post" className="flex flex-col gap-4">
      <input type="hidden" name="intent" value="adjust-stock" />
      <input type="hidden" name="variantId" value={variant.id} />
      <p>
        In stock now:{" "}
        <strong className="font-medium">{formatNumber(variant.stock)}</strong>
      </p>
      <TextField
        label="Quantity to add or remove"
        name="quantity"
        inputMode="numeric"
        errors={fieldErrors.quantity}
        required
      />
      <FieldError>{formError}</FieldError>
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="submit"
          name="direction"
          value="add"
          disabled={pending}
          className="max-md:h-11"
        >
          <PlusIcon aria-hidden="true" />
          Add
        </Button>
        <Button
          type="submit"
          name="direction"
          value="remove"
          variant="outline"
          disabled={pending}
          className="max-md:h-11"
        >
          <MinusIcon aria-hidden="true" />
          Remove
        </Button>
      </div>
    </Form>
  );
}
