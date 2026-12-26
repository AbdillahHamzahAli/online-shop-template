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
        {isLowest && "From "}
        {formatRupiah(price)}
      </span>
      {compareAtPrice !== null && (
        <span className="text-[0.8em] text-muted-foreground">
          <span className="sr-only">Price before discount </span>
          <s>{formatRupiah(compareAtPrice)}</s>
        </span>
      )}
    </p>
  );
}
