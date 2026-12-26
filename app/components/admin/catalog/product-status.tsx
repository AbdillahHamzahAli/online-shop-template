import { Badge } from "~/components/ui/badge";
import type { ProductStatus } from "~/lib/catalog/products.server";

const badges = {
  draft: { label: "Draft", variant: "secondary" },
  active: { label: "Active", variant: "default" },
  archived: { label: "Archived", variant: "outline" },
} as const satisfies Record<ProductStatus, unknown>;

export const statusOptions = Object.entries(badges).map(
  ([value, { label }]) => ({ value: value as ProductStatus, label }),
);

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  const { label, variant } = badges[status];
  return <Badge variant={variant}>{label}</Badge>;
}
