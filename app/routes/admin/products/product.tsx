import { ArrowLeftIcon } from "lucide-react";
import { data, Link, NavLink, Outlet } from "react-router";
import { Badge } from "~/components/ui/badge";
import { findProduct } from "~/lib/catalog/queries.server";
import { dbContext } from "~/lib/context.server";
import { requireUuid } from "~/lib/params.server";
import type { AdminProduct } from "~/lib/use-product";
import type { Route } from "./+types/product";

export async function loader({ params, context }: Route.LoaderArgs) {
  const productId = requireUuid(params.productId);
  const product = await findProduct(context.get(dbContext), productId);
  if (!product) throw data(null, { status: 404, statusText: "Not Found" });
  return { product };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `${loaderData?.product.name ?? "Product"} | Admin` }];
}

const statusBadges = {
  draft: { label: "Draft", variant: "secondary" },
  active: { label: "Active", variant: "default" },
  archived: { label: "Archived", variant: "outline" },
} as const;

const tabs = [
  { to: ".", label: "Details" },
  { to: "variants", label: "Variants" },
  { to: "images", label: "Images" },
];

export default function Product({ loaderData }: Route.ComponentProps) {
  const { product } = loaderData;
  const status = statusBadges[product.status];
  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <Link
          to="/admin/products"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          Products
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 text-2xl font-semibold wrap-anywhere">
            {product.name}
          </h1>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
      </div>
      <nav aria-label="Product" className="flex gap-1 border-b">
        {tabs.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            end
            className="-mb-px border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground"
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet context={product satisfies AdminProduct} />
    </>
  );
}
