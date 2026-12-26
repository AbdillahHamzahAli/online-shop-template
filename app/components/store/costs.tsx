import { formatRupiah } from "~/lib/format";
import { cn } from "~/lib/utils";

type CostsProps = {
  subtotal: number;
  discount: number;
  voucherCode: string | null;
  /** Null while no courier is chosen. */
  shippingCost: number | null;
};

export function Costs(props: CostsProps) {
  const { subtotal, discount, voucherCode, shippingCost } = props;
  const total = subtotal - discount + (shippingCost ?? 0);
  return (
    <dl className="flex flex-col gap-2">
      <Row label="Subtotal">{formatRupiah(subtotal)}</Row>
      {voucherCode && (
        <Row label={`Voucher ${voucherCode}`}>-{formatRupiah(discount)}</Row>
      )}
      <Row label="Shipping">
        {shippingCost === null ? "Not calculated yet" : formatRupiah(shippingCost)}
      </Row>
      <Row label="Total" className="mt-2 border-t pt-4 text-xl font-semibold">
        {formatRupiah(total)}
      </Row>
    </dl>
  );
}

type RowProps = {
  label: string;
  className?: string;
  children: React.ReactNode;
};

function Row({ label, className, children }: RowProps) {
  return (
    <div className={cn("flex justify-between gap-6", className)}>
      <dt className="min-w-0 wrap-anywhere">{label}</dt>
      <dd className="shrink-0">{children}</dd>
    </div>
  );
}
