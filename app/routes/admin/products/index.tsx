import { PackageIcon, PlusIcon } from "lucide-react";
import { Link, useNavigation } from "react-router";
import {
  ProductFilterBar,
  productSearch,
} from "~/components/admin/catalog/product-filter-bar";
import { ProductTable } from "~/components/admin/catalog/product-table";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { listCategories } from "~/lib/catalog/categories.server";
import { listProducts, productFilters } from "~/lib/catalog/products.server";
import { dbContext } from "~/lib/server/context.server";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/index";

export async function loader({ url, context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const filters = productFilters.parse(Object.fromEntries(url.searchParams));
  const [list, categories] = await Promise.all([
    listProducts(db, filters),
    listCategories(db),
  ]);
  return { ...list, filters, categories };
}

export function meta() {
  return [{ title: "Products | Admin" }];
}

export default function Products({ loaderData }: Route.ComponentProps) {
  const { products, total, page, pageCount, filters, categories } = loaderData;
  const isLoading = useNavigation().state === "loading";
  const isFiltered = Boolean(filters.q || filters.status || filters.category);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Products</h1>
        <Link
          to="/admin/products/new"
          className={cn(buttonVariants({ size: "lg" }))}
        >
          <PlusIcon aria-hidden="true" />
          New product
        </Link>
      </div>
      {total === 0 && !isFiltered ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No products yet</EmptyTitle>
            <EmptyDescription>
              Add the first product. It stays a draft until you activate it.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <ProductFilterBar filters={filters} categories={categories} />
          <div
            aria-busy={isLoading}
            className="flex flex-col gap-4 transition-opacity aria-busy:opacity-60"
          >
            {total === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyTitle>No products match these filters</EmptyTitle>
                </EmptyHeader>
                <EmptyContent>
                  <Link
                    to="/admin/products"
                    className={cn(buttonVariants({ variant: "outline" }))}
                  >
                    Clear filters
                  </Link>
                </EmptyContent>
              </Empty>
            ) : (
              <div className="rounded-lg border">
                <ProductTable products={products} />
              </div>
            )}
            {total > 0 && (
              <nav
                aria-label="Pages"
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <p className="text-sm text-muted-foreground">
                  {total} {total === 1 ? "product" : "products"}
                  {pageCount > 1 && `, page ${page} of ${pageCount}`}
                </p>
                {pageCount > 1 && (
                  <div className="flex gap-2">
                    <PageLink
                      label="Previous"
                      isDisabled={page === 1}
                      search={productSearch({ ...filters, page: page - 1 })}
                    />
                    <PageLink
                      label="Next"
                      isDisabled={page === pageCount}
                      search={productSearch({ ...filters, page: page + 1 })}
                    />
                  </div>
                )}
              </nav>
            )}
          </div>
        </>
      )}
    </>
  );
}

type PageLinkProps = { label: string; isDisabled: boolean; search: string };

function PageLink({ label, isDisabled, search }: PageLinkProps) {
  return isDisabled ? (
    <Button variant="outline" size="lg" disabled>
      {label}
    </Button>
  ) : (
    <Link
      to={{ pathname: "/admin/products", search }}
      className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
    >
      {label}
    </Link>
  );
}
