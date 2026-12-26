import { Link, useNavigate, useNavigation } from "react-router";
import { ProductGrid } from "~/components/store/product-grid";
import { buttonVariants } from "~/components/ui/button";
import { NativeSelect, NativeSelectOption } from "~/components/ui/native-select";
import {
  listStoreCategories,
  listStoreProducts,
  storeFilters,
} from "~/lib/catalog/storefront.server";
import { dbContext } from "~/lib/context.server";
import { formatNumber } from "~/lib/format";
import { SORT_ORDERS, type SortOrder, storeSearch } from "~/lib/store-search";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/products";

const sortLabels: Record<SortOrder, string> = {
  terbaru: "Terbaru",
  termurah: "Harga terendah",
  termahal: "Harga tertinggi",
};

export async function loader({ url, context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const filters = storeFilters.parse(Object.fromEntries(url.searchParams));
  const [list, categories] = await Promise.all([
    listStoreProducts(db, filters),
    listStoreCategories(db),
  ]);
  return { ...list, filters, categories, title: describe(filters, categories) };
}

function describe(
  { q, categorySlug }: { q: string; categorySlug: string },
  categories: { name: string; slug: string }[],
): string {
  if (q) return `Hasil pencarian “${q}”`;
  if (!categorySlug) return "Semua produk";
  const category = categories.find(({ slug }) => slug === categorySlug);
  return category?.name ?? "Kategori tidak ditemukan";
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `${loaderData?.title ?? "Produk"} | Toko Online` }];
}

export default function Products({ loaderData }: Route.ComponentProps) {
  const { products, total, page, pageCount, filters, categories, title } =
    loaderData;
  const navigate = useNavigate();
  const isLoading = useNavigation().state === "loading";
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 pt-12 md:px-8 md:pt-16">
      <h1 className="text-4xl font-semibold tracking-tight wrap-anywhere text-balance font-stretch-expanded md:text-6xl">
        {title}
      </h1>
      <div className="flex flex-wrap items-center justify-between gap-4">
        {categories.length > 0 && (
          <nav aria-label="Kategori" className="flex flex-wrap gap-2">
            {[{ name: "Semua", slug: "" }, ...categories].map(
              ({ name, slug }) => (
                <Link
                  key={slug}
                  to={{
                    search: storeSearch({ ...filters, categorySlug: slug, page: 1 }),
                  }}
                  preventScrollReset
                  aria-current={slug === filters.categorySlug || undefined}
                  className={cn(
                    buttonVariants({
                      variant:
                        slug === filters.categorySlug ? "default" : "outline",
                    }),
                    "h-10 px-4",
                  )}
                >
                  {name}
                </Link>
              ),
            )}
          </nav>
        )}
        {total > 1 && (
          <label className="flex items-center gap-3 text-sm">
            Urutkan
            <NativeSelect
              value={filters.sort}
              onChange={(event) => {
                const sort = event.target.value as SortOrder;
                void navigate(
                  { search: storeSearch({ ...filters, sort, page: 1 }) },
                  { preventScrollReset: true },
                );
              }}
              className="[&_select]:h-10"
            >
              {SORT_ORDERS.map((sort) => (
                <NativeSelectOption key={sort} value={sort}>
                  {sortLabels[sort]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        )}
      </div>
      <div
        aria-busy={isLoading}
        className="flex flex-col gap-12 transition-opacity aria-busy:opacity-60"
      >
        {/* Product names are level 3 here and on the home page. */}
        <h2 className="sr-only">Daftar produk</h2>
        {total === 0 ? (
          <NothingFound hasFilters={Boolean(filters.q || filters.categorySlug)} />
        ) : (
          <ProductGrid products={products} />
        )}
        {total > 0 && (
          <nav
            aria-label="Halaman"
            className="flex flex-wrap items-center justify-between gap-4 text-sm"
          >
            <p role="status">
              {formatNumber(total)} produk
              {pageCount > 1 && `, halaman ${page} dari ${pageCount}`}
            </p>
            <div className="flex gap-6">
              {page > 1 && (
                <Link
                  to={{ search: storeSearch({ ...filters, page: page - 1 }) }}
                  className="py-2 underline underline-offset-4"
                >
                  Sebelumnya
                </Link>
              )}
              {page < pageCount && (
                <Link
                  to={{ search: storeSearch({ ...filters, page: page + 1 }) }}
                  className="py-2 underline underline-offset-4"
                >
                  Berikutnya
                </Link>
              )}
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}

function NothingFound({ hasFilters }: { hasFilters: boolean }) {
  if (!hasFilters) {
    return <p>Belum ada produk yang dijual. Silakan kembali lagi nanti.</p>;
  }
  return (
    <div className="flex flex-col items-start gap-6">
      <p role="status" className="max-w-prose">
        Tidak ada produk yang cocok. Coba kata yang lebih singkat, atau lihat
        semua produk.
      </p>
      <Link
        to="/produk"
        className={cn(buttonVariants({ size: "lg" }), "h-11 px-5")}
      >
        Lihat semua produk
      </Link>
    </div>
  );
}
