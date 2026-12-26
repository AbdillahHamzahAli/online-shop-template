import { type ReactElement, useState } from "react";
import { TextField } from "~/components/admin/variants/text-field";
import { useActionFetcher } from "~/components/admin/variants/use-action-fetcher";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import { possibleActions } from "~/lib/orders/actions";
import type { AdminOrder } from "~/lib/orders/admin-orders.server";
import { courierName } from "~/lib/orders/courier-name";
import { FormDialog } from "./form-dialog";

/** The steps that are possible now. Refunds are below each payment. */
export function OrderActions({ order }: { order: AdminOrder }) {
  const can = possibleActions(order.status);
  const isPaid = order.payments.some(({ status }) => status === "paid");
  if (!can.process && !can.ship && !can.complete && !can.cancel) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {can.ship && (
        <FormDialog
          title="Ship this order"
          trigger={<Button className="max-md:h-11">Ship order</Button>}
        >
          {(close) => (
            <TrackingForm order={order} intent="ship" onSuccess={close} />
          )}
        </FormDialog>
      )}
      {can.process && <StartProcessing />}
      {can.complete && (
        <ConfirmAction
          intent="complete"
          trigger={<Button className="max-md:h-11">Mark as completed</Button>}
          title="Mark this order as completed?"
          description="Do this once the parcel has arrived. It cannot be undone, but you can still refund the order."
          confirmLabel="Mark as completed"
        />
      )}
      {can.cancel && (
        <ConfirmAction
          intent="cancel"
          trigger={
            <Button variant="outline" className="max-md:h-11">
              Cancel order
            </Button>
          }
          title="Cancel this order?"
          description={`The products go back into stock. ${
            isPaid ? "Refund the payment after this. " : ""
          }This cannot be undone.`}
          confirmLabel="Cancel order"
          dismissLabel="Keep order"
          isDestructive
        />
      )}
    </div>
  );
}

function StartProcessing() {
  const { Form, pending, formError } = useActionFetcher();
  return (
    <Form method="post">
      <Button
        type="submit"
        name="intent"
        value="process"
        variant="outline"
        disabled={pending}
        className="max-md:h-11"
      >
        Start processing
      </Button>
      <FieldError className="mt-2">{formError}</FieldError>
    </Form>
  );
}

type TrackingFormProps = {
  order: Pick<AdminOrder, "courier" | "courierService" | "trackingNumber">;
  intent: "ship" | "correct-tracking";
  onSuccess: () => void;
};

export function TrackingForm({ order, intent, onSuccess }: TrackingFormProps) {
  const { Form, pending, formError, fieldErrors } = useActionFetcher(onSuccess);
  return (
    <Form method="post" className="flex flex-col gap-4">
      <input type="hidden" name="intent" value={intent} />
      <p>
        The shopper paid for{" "}
        <strong className="font-medium">
          {courierName(order.courier)} {order.courierService}
        </strong>
        .
      </p>
      <TextField
        label="Tracking number"
        name="trackingNumber"
        description="The shopper sees it on the order page."
        defaultValue={order.trackingNumber ?? ""}
        errors={fieldErrors.trackingNumber}
        required
      />
      <FieldError>{formError}</FieldError>
      <Button type="submit" disabled={pending} className="max-md:h-11">
        {intent === "ship" ? "Mark as shipped" : "Save"}
      </Button>
    </Form>
  );
}

type ConfirmActionProps = {
  intent: string;
  /** Extra form fields, sent along with the intent. */
  fields?: Record<string, string>;
  /** The button that opens the dialog. */
  trigger: ReactElement;
  title: string;
  description: string;
  confirmLabel: string;
  dismissLabel?: string;
  isDestructive?: boolean;
};

/** Posts an intent to the current route after confirmation. */
export function ConfirmAction(props: ConfirmActionProps) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={props.trigger} />
      <AlertDialogContent>
        <ConfirmForm {...props} onSuccess={() => setOpen(false)} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ConfirmForm({
  intent,
  fields = {},
  title,
  description,
  confirmLabel,
  dismissLabel = "Back",
  isDestructive,
  onSuccess,
}: ConfirmActionProps & { onSuccess: () => void }) {
  const { Form, pending, formError } = useActionFetcher(onSuccess);
  return (
    <Form method="post" className="contents">
      <input type="hidden" name="intent" value={intent} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <FieldError>{formError}</FieldError>
      <AlertDialogFooter>
        <AlertDialogCancel className="max-md:h-11">
          {dismissLabel}
        </AlertDialogCancel>
        <AlertDialogAction
          type="submit"
          variant={isDestructive ? "destructive" : "default"}
          disabled={pending}
          className="max-md:h-11"
        >
          {confirmLabel}
        </AlertDialogAction>
      </AlertDialogFooter>
    </Form>
  );
}
