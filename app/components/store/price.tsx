import { formatRupiah } from "~/lib/format";
import { cn } from "~/lib/utils";

type PriceProps = {
  price: number;
  compareAtPrice: number | null;
  /** Set when other variants cost more. */
  isLowest?: boolean;
  className?: string;
};

export function Price(props: PriceProps) {
  const { price, compareAtPrice, isLowest, className } = props;
  return (
    <p className={cn("flex flex-wrap items-baseline gap-x-2", className)}>
      <span className="font-semibold">
        {isLowest && "Mulai "}
        {formatRupiah(price)}
      </span>
      {compareAtPrice !== null && (
        <span className="text-[0.8em] text-muted-foreground">
          <span className="sr-only">Harga sebelum diskon </span>
          <s>{formatRupiah(compareAtPrice)}</s>
        </span>
      )}
    </p>
  );
}
