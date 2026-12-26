import { useId, useState } from "react";
import { TextField } from "~/components/admin/variants/text-field";
import { useActionFetcher } from "~/components/admin/variants/use-action-fetcher";
import { Button } from "~/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "~/components/ui/native-select";
import { formatNumber } from "~/lib/format";
import { toWibInput } from "~/lib/payments/wib";
import type { VoucherListItem } from "~/lib/vouchers/manage-vouchers.server";

type VoucherFormProps = {
  /** The voucher to edit. Without it, the form creates one. */
  voucher?: VoucherListItem;
  onSuccess: () => void;
};

const numberValue = (value: number | null | undefined) =>
  value ? formatNumber(value) : undefined;
const timeValue = (value: Date | null | undefined) =>
  value ? toWibInput(value) : undefined;

export function VoucherForm({ voucher, onSuccess }: VoucherFormProps) {
  const { Form, pending, formError, fieldErrors } = useActionFetcher(onSuccess);
  const typeId = useId();
  const [type, setType] = useState(voucher?.type ?? "percentage");
  const isPercentage = type === "percentage";
  return (
    <Form method="post">
      <input
        type="hidden"
        name="intent"
        value={voucher ? "update" : "create"}
      />
      {voucher && <input type="hidden" name="voucherId" value={voucher.id} />}
      <FieldGroup>
        <TextField
          label="Code"
          name="code"
          description="Letters and digits. Shoppers can type it in lowercase too."
          placeholder="HEMAT10"
          className="uppercase placeholder:normal-case max-md:h-11"
          defaultValue={voucher?.code}
          errors={fieldErrors.code}
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={!!fieldErrors.type}>
            <FieldLabel htmlFor={typeId}>Type</FieldLabel>
            <NativeSelect
              id={typeId}
              name="type"
              value={type}
              onChange={(event) =>
                setType(event.target.value as typeof type)
              }
              className="w-full max-md:[&_select]:h-11"
            >
              <NativeSelectOption value="percentage">
                Percentage
              </NativeSelectOption>
              <NativeSelectOption value="fixed">Fixed amount</NativeSelectOption>
            </NativeSelect>
            <FieldError>{fieldErrors.type?.[0]}</FieldError>
          </Field>
          <TextField
            label={isPercentage ? "Discount (%)" : "Discount (Rp)"}
            name="value"
            inputMode="numeric"
            placeholder={isPercentage ? "10" : "25.000"}
            defaultValue={numberValue(voucher?.value)}
            errors={fieldErrors.value}
            required
          />
          {isPercentage && (
            <TextField
              label="Highest discount (Rp)"
              name="maxDiscount"
              inputMode="numeric"
              description="Optional."
              defaultValue={numberValue(voucher?.maxDiscount)}
              errors={fieldErrors.maxDiscount}
            />
          )}
          <TextField
            label="Minimum subtotal (Rp)"
            name="minSubtotal"
            inputMode="numeric"
            description="Optional. Without shipping costs."
            defaultValue={numberValue(voucher?.minSubtotal)}
            errors={fieldErrors.minSubtotal}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Starts (WIB)"
            name="startsAt"
            type="datetime-local"
            description="Optional. Empty means right away."
            defaultValue={timeValue(voucher?.startsAt)}
            errors={fieldErrors.startsAt}
          />
          <TextField
            label="Ends (WIB)"
            name="endsAt"
            type="datetime-local"
            description="Optional. Empty means never."
            defaultValue={timeValue(voucher?.endsAt)}
            errors={fieldErrors.endsAt}
          />
          <TextField
            label="Total uses"
            name="usageLimit"
            inputMode="numeric"
            description="Optional. Empty means unlimited."
            defaultValue={numberValue(voucher?.usageLimit)}
            errors={fieldErrors.usageLimit}
          />
          <TextField
            label="Uses per customer"
            name="perCustomerLimit"
            inputMode="numeric"
            description="Optional. Counted by email."
            defaultValue={numberValue(voucher?.perCustomerLimit)}
            errors={fieldErrors.perCustomerLimit}
          />
        </div>
        <FieldError>{formError}</FieldError>
        <Button
          type="submit"
          disabled={pending}
          className="max-md:h-11 sm:self-start"
        >
          {pending ? "Saving..." : voucher ? "Save" : "Create voucher"}
        </Button>
      </FieldGroup>
    </Form>
  );
}
