import { isRouteErrorResponse, Link, Outlet } from "react-router";
import { StoreShell } from "~/components/store/store-shell";
import { buttonVariants } from "~/components/ui/button";
import { listStoreCategories } from "~/lib/catalog/storefront.server";
import { dbContext } from "~/lib/context.server";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/layout";

/** What the footer shows. */
export async function loader({ context }: Route.LoaderArgs) {
  return {
    categories: await listStoreCategories(context.get(dbContext)),
    year: new Date().getFullYear(),
  };
}

/** The footer does not depend on the page, so it loads once per visit. */
export function shouldRevalidate() {
  return false;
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
