import { Trash2Icon } from "lucide-react";
import { ConfirmDelete } from "~/components/admin/catalog/confirm-delete";
import { useActionFetcher } from "~/components/admin/variants/use-action-fetcher";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { formatNumber, formatRupiah } from "~/lib/format";
import type {
  VoucherListItem,
  VoucherStatus,
} from "~/lib/vouchers/manage-vouchers.server";

const badges = {
  active: { label: "Active", variant: "default" },
  scheduled: { label: "Scheduled", variant: "secondary" },
  usedUp: { label: "Used up", variant: "outline" },
  ended: { label: "Ended", variant: "outline" },
  inactive: { label: "Inactive", variant: "outline" },
} as const satisfies Record<VoucherStatus, unknown>;

type VoucherListProps = {
  vouchers: VoucherListItem[];
  onEdit: (voucher: VoucherListItem) => void;
};

export function VoucherList({ vouchers, onEdit }: VoucherListProps) {
  return (
    <ul className="divide-y rounded-xl border">
      {vouchers.map((voucher) => (
        <VoucherRow
          key={voucher.id}
          voucher={voucher}
          onEdit={() => onEdit(voucher)}
        />
      ))}
    </ul>
  );
}

type VoucherRowProps = { voucher: VoucherListItem; onEdit: () => void };

function VoucherRow({ voucher, onEdit }: VoucherRowProps) {
  const { id, code, status, isActive, hasOrders } = voucher;
  const { Form, pending } = useActionFetcher();
  const badge = badges[status];
  return (
    <li className="grid items-center gap-x-6 gap-y-3 p-4 text-sm lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 font-medium wrap-anywhere">{code}</h2>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </div>
        <p>{describeDiscount(voucher)}</p>
      </div>
      <div className="min-w-0 text-muted-foreground tabular-nums">
        <p>{describeUses(voucher)}</p>
        <p>{describePeriod(voucher)}</p>
      </div>
      <div className="flex gap-2">
        <Button
          variant="outline"
          className="max-md:h-11 max-md:flex-1"
          aria-label={`Edit ${code}`}
          onClick={onEdit}
        >
          Edit
        </Button>
        <Form method="post" className="max-md:flex-1">
          <input type="hidden" name="intent" value="set-active" />
          <input type="hidden" name="voucherId" value={id} />
          <input type="hidden" name="isActive" value={String(!isActive)} />
          <Button
            type="submit"
            variant="outline"
            className="w-full max-md:h-11 lg:w-24"
            aria-label={`${isActive ? "Deactivate" : "Activate"} ${code}`}
            disabled={pending}
          >
            {isActive ? "Deactivate" : "Activate"}
          </Button>
        </Form>
        {hasOrders ? (
          // Keeps the buttons of all rows in line.
          <span className="size-8 max-lg:hidden" />
        ) : (
          <ConfirmDelete
            title={`Delete ${code}?`}
            description="No order used this voucher."
            trigger={
              <Button
                variant="ghost"
                size="icon"
                className="max-md:size-11"
                aria-label={`Delete ${code}`}
              >
                <Trash2Icon aria-hidden="true" />
              </Button>
            }
          >
            <input type="hidden" name="voucherId" value={id} />
          </ConfirmDelete>
        )}
      </div>
    </li>
  );
}

function describeDiscount(voucher: VoucherListItem) {
  const { type, value, maxDiscount, minSubtotal } = voucher;
  const parts = [type === "percentage" ? `${value}% off` : `${formatRupiah(value)} off`];
  if (maxDiscount) parts.push(`at most ${formatRupiah(maxDiscount)}`);
  if (minSubtotal) parts.push(`from ${formatRupiah(minSubtotal)}`);
  return parts.join(", ");
}

function describeUses({ usedCount, usageLimit, perCustomerLimit }: VoucherListItem) {
  const used =
    usageLimit === null
      ? `Used ${formatNumber(usedCount)}×`
      : `Used ${formatNumber(usedCount)} of ${formatNumber(usageLimit)}`;
  return perCustomerLimit === null
    ? used
    : `${used}, ${formatNumber(perCustomerLimit)} per customer`;
}

const shortTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

function describePeriod({ startsAt, endsAt }: VoucherListItem) {
  if (!startsAt && !endsAt) return "No end date";
  const parts = [];
  if (startsAt) parts.push(`from ${shortTime.format(startsAt)}`);
  if (endsAt) parts.push(`until ${shortTime.format(endsAt)}`);
  const text = `${parts.join(" ")} WIB`;
  return text[0].toUpperCase() + text.slice(1);
}
