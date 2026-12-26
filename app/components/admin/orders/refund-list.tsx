import { TextField } from "~/components/admin/variants/text-field";
import { useActionFetcher } from "~/components/admin/variants/use-action-fetcher";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import { formatRupiah } from "~/lib/format";
import type { AdminRefund } from "~/lib/orders/admin-orders.server";
import { formatDateTime } from "~/lib/orders/dates";
import { CopyButton } from "./copy-button";
import { FormDialog } from "./form-dialog";
import { ConfirmAction } from "./order-actions";

const badges = {
  pending: { label: "To send", variant: "destructive" },
  succeeded: { label: "Sent", variant: "secondary" },
  failed: { label: "Failed", variant: "outline" },
} as const;

export function RefundList({ refunds }: { refunds: AdminRefund[] }) {
  return (
    <ul className="flex flex-col divide-y border-t">
      {refunds.map((refund) => (
        <RefundItem key={refund.id} refund={refund} />
      ))}
    </ul>
  );
}

function RefundItem({ refund }: { refund: AdminRefund }) {
  const { label, variant } = badges[refund.status];
  const { account, reference, createdBy } = refund;
  return (
    <li className="flex flex-col gap-3 py-4 last:pb-0">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium tabular-nums">
            Refund of {formatRupiah(refund.amount)}
          </h3>
          <Badge variant={variant}>{label}</Badge>
        </div>
        <p className="wrap-anywhere">{refund.reason}</p>
        <p className="text-muted-foreground wrap-anywhere">
          {account
            ? `Bank transfer to ${account.bank} ${account.maskedNumber}, ${account.holder}`
            : "In the DOKU dashboard"}
        </p>
        {reference && (
          <p className="text-muted-foreground wrap-anywhere">
            Reference {reference}
          </p>
        )}
        <p className="text-muted-foreground">
          Recorded {formatDateTime(refund.createdAt)}
          {createdBy && ` by ${createdBy}`}
        </p>
      </div>
      {refund.status === "pending" && (
        <div className="flex flex-wrap gap-2">
          <FormDialog
            title={`Send ${formatRupiah(refund.amount)}`}
            trigger={<Button className="max-md:h-11">Record as sent</Button>}
          >
            {(close) => <SentForm refund={refund} onSuccess={close} />}
          </FormDialog>
          <ConfirmAction
            intent="fail-refund"
            fields={{ refundId: refund.id }}
            trigger={
              <Button variant="outline" className="max-md:h-11">
                Could not send
              </Button>
            }
            title="Mark this refund as failed?"
            description="Only do this if no money was sent. The amount can then be refunded again."
            confirmLabel="Mark as failed"
            isDestructive
          />
        </div>
      )}
    </li>
  );
}

type SentFormProps = { refund: AdminRefund; onSuccess: () => void };

function SentForm({ refund, onSuccess }: SentFormProps) {
  const { Form, pending, formError, fieldErrors } = useActionFetcher(onSuccess);
  const { account } = refund;
  return (
    <Form method="post" className="flex flex-col gap-4">
      <input type="hidden" name="intent" value="complete-refund" />
      <input type="hidden" name="refundId" value={refund.id} />
      {account ? (
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0 wrap-anywhere">
            <p>{account.bank}</p>
            <p className="text-base font-medium tabular-nums">
              {account.number}
            </p>
            <p>{account.holder}</p>
          </div>
          {account.number && (
            <CopyButton text={account.number} what="account number" />
          )}
        </div>
      ) : (
        <p>Refund this amount in the DOKU dashboard first.</p>
      )}
      <TextField
        label="Reference number"
        name="reference"
        description={
          account
            ? "From the receipt of the bank transfer."
            : "From the refund in the DOKU dashboard."
        }
        errors={fieldErrors.reference}
        required
      />
      <FieldError>{formError}</FieldError>
      <Button type="submit" disabled={pending} className="max-md:h-11">
        Record as sent
      </Button>
    </Form>
  );
}
