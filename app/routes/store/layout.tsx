import {
  isRouteErrorResponse,
  Link,
  Outlet,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import { StoreShell } from "~/components/store/store-shell";
import { buttonVariants } from "~/components/ui/button";
import { countCartUnits } from "~/lib/cart/cart.server";
import { readCartId } from "~/lib/cart/cart-cookie.server";
import { listStoreCategories } from "~/lib/catalog/storefront.server";
import { configContext, dbContext } from "~/lib/context.server";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/layout";

/** What the header and the footer show. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const cartId = await readCartId(request, context.get(configContext));
  const [categories, cartUnits] = await Promise.all([
    listStoreCategories(db),
    countCartUnits(db, cartId),
  ]);
  return { categories, cartUnits, year: new Date().getFullYear() };
}

/** Only a form can change the cart, so links do not load this again. */
export function shouldRevalidate(args: ShouldRevalidateFunctionArgs) {
  const { formMethod, defaultShouldRevalidate } = args;
  const isChange = formMethod !== undefined && formMethod !== "GET";
  return isChange && defaultShouldRevalidate;
}

export function meta({ error }: Route.MetaArgs) {
  return [{ title: error ? describe(error).title : "Toko Online" }];
}

export default function StoreLayout() {
  return (
    <StoreShell>
      <Outlet />
    </StoreShell>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const { title, advice } = describe(error);
  return (
    <StoreShell>
      <div className="mx-auto flex w-full max-w-7xl flex-col items-start gap-6 px-4 pt-16 md:px-8">
        <h1 className="text-4xl font-semibold tracking-tight text-balance font-stretch-expanded md:text-6xl">
          {title}
        </h1>
        <p className="max-w-prose">{advice}</p>
        <Link
          to="/produk"
          className={cn(buttonVariants({ size: "lg" }), "h-11 px-5")}
        >
          Lihat semua produk
        </Link>
      </div>
    </StoreShell>
  );
}

function describe(error: unknown) {
  return isRouteErrorResponse(error) && error.status === 404
    ? {
        title: "Halaman tidak ditemukan",
        advice:
          "Alamatnya mungkin salah, atau produknya sudah tidak dijual lagi.",
      }
    : {
        title: "Halaman gagal dimuat",
        advice: "Muat ulang halaman ini, atau coba lagi beberapa saat lagi.",
      };
}
