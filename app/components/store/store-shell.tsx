import { ShoppingBagIcon, StoreIcon } from "lucide-react";
import { Link, useRouteLoaderData } from "react-router";
import { Toaster } from "~/components/ui/toast";
import { formatNumber } from "~/lib/format";
import type { loader } from "~/routes/store/layout";
import { StoreFooter } from "./store-footer";

/** The frame of every store page, including error pages. */
export function StoreShell({ children }: { children: React.ReactNode }) {
  return (
    // Toasts are outside the frame, so they need the look of the store too.
    <Toaster className="store">
      <div className="store bg-background text-foreground">
        {/* Fills the screen, so the footer only shows after scrolling. */}
        <div className="flex min-h-dvh flex-col">
          <a
            href="#content"
            className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-background focus:p-4"
          >
            Skip to content
          </a>
          <header className="dark bg-background text-foreground">
            <div className="mx-auto flex w-full max-w-7xl items-center gap-x-4 px-4 py-4 md:gap-x-8 md:px-8">
              <Link
                to="/products"
                className="flex items-center gap-2 text-lg font-semibold font-stretch-expanded"
              >
                <StoreIcon className="size-5" aria-hidden="true" />
                Toko Online
              </Link>
              <Link
                to="/products"
                className="ml-auto py-2 text-sm underline-offset-4 hover:underline"
              >
                Products
              </Link>
              <CartLink />
            </div>
          </header>
          <main id="content" className="flex flex-1 flex-col pb-24">
            {children}
          </main>
        </div>
        <StoreFooter />
      </div>
    </Toaster>
  );
}

function CartLink() {
  // Missing on the error page when the layout itself could not load.
  const data = useRouteLoaderData<typeof loader>("routes/store/layout");
  const units = data?.cartUnits ?? 0;
  return (
    <Link
      to="/cart"
      className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 text-sm font-semibold"
    >
      <ShoppingBagIcon className="size-5" aria-hidden="true" />
      <span className="sr-only">Cart, </span>
      <span className={units === 0 ? "sr-only" : undefined}>
        {formatNumber(units)}
      </span>
      <span className="sr-only"> {units === 1 ? "item" : "items"}</span>
    </Link>
  );
}
