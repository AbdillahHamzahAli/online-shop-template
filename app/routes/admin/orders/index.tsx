import { ShoppingBagIcon } from "lucide-react";
import { Link, useNavigation } from "react-router";
import {
  OrderFilterBar,
  orderSearch,
} from "~/components/admin/orders/order-filter-bar";
import { OrderTable } from "~/components/admin/orders/order-table";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { listOrders, orderFilters } from "~/lib/orders/admin-orders.server";
import { dbContext } from "~/lib/server/context.server";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/index";

export async function loader({ url, context }: Route.LoaderArgs) {
  const filters = orderFilters.parse(Object.fromEntries(url.searchParams));
  const list = await listOrders(context.get(dbContext), filters);
  return { ...list, filters };
}

export function meta() {
  return [{ title: "Orders | Admin" }];
}

export default function Orders({ loaderData }: Route.ComponentProps) {
  const { orders, total, page, pageCount, filters } = loaderData;
  const isLoading = useNavigation().state === "loading";
  const isFiltered = Boolean(filters.q || filters.status);
  return (
    <>
      <h1 className="text-2xl font-semibold">Orders</h1>
      {total === 0 && !isFiltered ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShoppingBagIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No orders yet</EmptyTitle>
            <EmptyDescription>
              Orders appear here as soon as a shopper checks out.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <OrderFilterBar filters={filters} />
          <div
            aria-busy={isLoading}
            className="flex flex-col gap-4 transition-opacity aria-busy:opacity-60"
          >
            {total === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyTitle>No orders match these filters</EmptyTitle>
                </EmptyHeader>
                <EmptyContent>
                  <Link
                    to="/admin/orders"
                    className={cn(buttonVariants({ variant: "outline" }))}
                  >
                    Clear filters
                  </Link>
                </EmptyContent>
              </Empty>
            ) : (
              <>
                <div className="rounded-lg border">
                  <OrderTable orders={orders} />
                </div>
                <nav
                  aria-label="Pages"
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <p className="text-sm text-muted-foreground">
                    {total} {total === 1 ? "order" : "orders"}
                    {pageCount > 1 && `, page ${page} of ${pageCount}`}
                  </p>
                  {pageCount > 1 && (
                    <div className="flex gap-2">
                      <PageLink
                        label="Previous"
                        isDisabled={page === 1}
                        search={orderSearch({ ...filters, page: page - 1 })}
                      />
                      <PageLink
                        label="Next"
                        isDisabled={page === pageCount}
                        search={orderSearch({ ...filters, page: page + 1 })}
                      />
                    </div>
                  )}
                </nav>
              </>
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
      to={{ pathname: "/admin/orders", search }}
      className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
    >
      {label}
    </Link>
  );
}
