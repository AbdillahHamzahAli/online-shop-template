import { Trash2Icon } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import type { AdminVariant } from "~/lib/catalog/variants.server";
import { formatRupiah } from "~/lib/format";
import { formatNumber } from "./format-number";

export type VariantAction = "edit" | "stock" | "delete";

type VariantListProps = {
  variants: AdminVariant[];
  /** The options in display order, or the SKU without options. */
  labelOf: (variant: AdminVariant) => string;
  onAction: (action: VariantAction, variant: AdminVariant) => void;
};

export function VariantList({ variants, labelOf, onAction }: VariantListProps) {
  return (
    <ul className="divide-y rounded-xl border">
      {variants.map((variant) => (
        <VariantRow
          key={variant.id}
          variant={variant}
          label={labelOf(variant)}
          onAction={(action) => onAction(action, variant)}
        />
      ))}
    </ul>
  );
}

type VariantRowProps = {
  variant: AdminVariant;
  label: string;
  onAction: (action: VariantAction) => void;
};

function VariantRow({ variant, label, onAction }: VariantRowProps) {
  const { sku, price, compareAtPrice, stock, weightGrams, isActive } = variant;
  return (
    <li className="grid grid-cols-2 items-center gap-x-4 gap-y-3 p-4 text-sm md:grid-cols-[minmax(0,1fr)_9rem_7rem_auto]">
      <div className="min-w-0 max-md:col-span-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 font-medium wrap-anywhere">{label}</h3>
          {!isActive && <Badge variant="secondary">Inactive</Badge>}
        </div>
        <p className="text-muted-foreground wrap-anywhere">
          {label !== sku && `${sku}, `}
          {formatNumber(weightGrams)} g
        </p>
      </div>
      <div className="tabular-nums">
        <p>{formatRupiah(price)}</p>
        {compareAtPrice !== null && (
          <p className="text-muted-foreground">
            <span className="sr-only">Strikethrough price </span>
            <s>{formatRupiah(compareAtPrice)}</s>
          </p>
        )}
      </div>
      <p className="tabular-nums max-md:text-right">
        {stock > 0 ? (
          `${formatNumber(stock)} in stock`
        ) : (
          <span className="text-destructive">Out of stock</span>
        )}
      </p>
      <div className="flex gap-2 max-md:col-span-2">
        <Button
          variant="outline"
          className="max-md:h-11 max-md:flex-1"
          aria-label={`Adjust stock of ${label}`}
          onClick={() => onAction("stock")}
        >
          Adjust stock
        </Button>
        <Button
          variant="outline"
          className="max-md:h-11 max-md:flex-1"
          aria-label={`Edit ${label}`}
          onClick={() => onAction("edit")}
        >
          Edit
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="max-md:size-11"
          aria-label={`Delete ${label}`}
          onClick={() => onAction("delete")}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}
