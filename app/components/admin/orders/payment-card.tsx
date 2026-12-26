import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { formatRupiah } from "~/lib/format";
import { possibleActions } from "~/lib/orders/actions";
import type { AdminOrder, AdminPayment } from "~/lib/orders/admin-orders.server";
import { FormDialog } from "./form-dialog";
import { channelName } from "./channel-name";
import { RefundForm } from "./refund-form";
import { RefundList } from "./refund-list";

const statusLabels = {
  pending: "Waiting for payment",
  paid: "Paid",
  expired: "Expired",
  cancelled: "Cancelled",
} as const satisfies Record<AdminPayment["status"], string>;

export function PaymentCard({ order }: { order: AdminOrder }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Payment</h2>
        </CardTitle>
        {order.payments.length === 0 && (
          <CardDescription>
            {order.total === 0
              ? "Nothing to pay. The voucher covered the whole order."
              : "The shopper has not started a payment yet."}
          </CardDescription>
        )}
      </CardHeader>
      {order.payments.length > 0 && (
        <CardContent>
          <ul className="flex flex-col divide-y">
            {order.payments.map((payment) => (
              <PaymentItem key={payment.id} order={order} payment={payment} />
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}

type PaymentItemProps = { order: AdminOrder; payment: AdminPayment };

function PaymentItem({ order, payment }: PaymentItemProps) {
  const { status, amount, refundedAmount, channel, refunds } = payment;
  const isPaid = status === "paid";
  const left = amount - refundedAmount;
  const canRefund = possibleActions(order.status).refund;
  return (
    <li className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium tabular-nums">
              {formatRupiah(amount)}
            </span>
            <Badge variant={isPaid ? "secondary" : "outline"}>
              {statusLabels[status]}
            </Badge>
          </div>
          {channel && <p>{channelName(channel)}</p>}
          <p className="text-muted-foreground wrap-anywhere">
            Invoice {payment.invoiceNumber}
          </p>
          {isPaid && refundedAmount > 0 && left > 0 && (
            <p className="text-muted-foreground tabular-nums">
              {formatRupiah(left)} left to refund
            </p>
          )}
        </div>
        {isPaid && left > 0 && canRefund && (
          <FormDialog
            title="Refund this payment"
            trigger={
              <Button variant="outline" className="max-md:h-11">
                Refund
              </Button>
            }
          >
            {(close) => <RefundForm payment={payment} onSuccess={close} />}
          </FormDialog>
        )}
      </div>
      {isPaid && !canRefund && (
        <p className="text-muted-foreground">
          To refund this payment, cancel the order first.
        </p>
      )}
      {refunds.length > 0 && <RefundList refunds={refunds} />}
    </li>
  );
}
