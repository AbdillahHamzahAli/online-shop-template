import { useId, useState } from "react";
import { TextField } from "~/components/admin/variants/text-field";
import { useActionFetcher } from "~/components/admin/variants/use-action-fetcher";
import { Button } from "~/components/ui/button";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "~/components/ui/native-select";
import { formatNumber } from "~/lib/format";
import type { AdminPayment } from "~/lib/orders/admin-orders.server";

type RefundFormProps = { payment: AdminPayment; onSuccess: () => void };

/** Records a refund. The admin sends the money and closes it after that. */
export function RefundForm({ payment, onSuccess }: RefundFormProps) {
  const { Form, pending, formError, fieldErrors } = useActionFetcher(onSuccess);
  const methodId = useId();
  // The same for every attempt with this form, so a retry cannot refund twice.
  const [requestId] = useState(() => crypto.randomUUID());
  // DOKU only describes refunds in its dashboard for cards.
  const [method, setMethod] = useState(
    payment.channel?.includes("CREDIT_CARD") ? "online" : "bank_transfer",
  );
  return (
    <Form method="post" className="flex flex-col gap-4">
      <input type="hidden" name="intent" value="refund" />
      <input type="hidden" name="paymentId" value={payment.id} />
      <input type="hidden" name="requestId" value={requestId} />
      <TextField
        label="Amount in rupiah"
        name="amount"
        inputMode="numeric"
        defaultValue={formatNumber(payment.amount - payment.refundedAmount)}
        errors={fieldErrors.amount}
        required
      />
      <TextField
        label="Reason"
        name="reason"
        errors={fieldErrors.reason}
        required
      />
      <Field>
        <FieldLabel htmlFor={methodId}>How you send the money</FieldLabel>
        <NativeSelect
          id={methodId}
          name="method"
          className="w-full"
          value={method}
          onChange={(event) => setMethod(event.target.value)}
        >
          <NativeSelectOption value="bank_transfer">
            Bank transfer
          </NativeSelectOption>
          <NativeSelectOption value="online">DOKU dashboard</NativeSelectOption>
        </NativeSelect>
      </Field>
      {method === "bank_transfer" ? (
        <>
          <TextField
            label="Bank"
            name="bankName"
            errors={fieldErrors.bankName}
            required
          />
          <TextField
            label="Account number"
            name="bankAccountNumber"
            inputMode="numeric"
            errors={fieldErrors.bankAccountNumber}
            required
          />
          <TextField
            label="Account holder"
            name="bankAccountName"
            errors={fieldErrors.bankAccountName}
            required
          />
        </>
      ) : (
        <p className="text-muted-foreground">
          If the DOKU dashboard has no refund button for this payment, use a bank
          transfer.
        </p>
      )}
      <p className="text-muted-foreground">
        This does not send any money. It reserves the amount until you record
        that you sent it.
      </p>
      <FieldError>{formError}</FieldError>
      <Button type="submit" disabled={pending} className="max-md:h-11">
        Record refund
      </Button>
    </Form>
  );
}
