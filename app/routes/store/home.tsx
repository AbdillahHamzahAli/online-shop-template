import { Link } from "react-router";
import {
  CategoryIndex,
  type CategoryIndexEntry,
} from "~/components/store/category-index";
import { ProductGrid } from "~/components/store/product-grid";
import {
  listCategoryCovers,
  listNewestProducts,
  listStoreCategories,
} from "~/lib/catalog/storefront.server";
import { dbContext } from "~/lib/context.server";
import type { Route } from "./+types/home";

const MAX_CATEGORIES = 6;
const NEWEST_COUNT = 6;

export async function loader({ context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const [categories, covers, newest] = await Promise.all([
    listStoreCategories(db),
    listCategoryCovers(db),
    listNewestProducts(db, NEWEST_COUNT),
  ]);
  const entries: CategoryIndexEntry[] = [...categories]
    .sort((a, b) => b.productCount - a.productCount)
    .slice(0, MAX_CATEGORIES)
    .map(({ name, slug }) => ({
      label: name,
      slug,
      imageKey: covers.get(slug),
    }));
  entries.push({
    label: "Semua produk",
    slug: null,
    imageKey: newest.find(({ image }) => image)?.image.r2Key,
  });
  return { entries, newest };
}

export function meta() {
  return [
    { title: "Toko Online" },
    { name: "description", content: "Lihat semua produk di Toko Online." },
  ];
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { entries, newest } = loaderData;
  return (
    <>
      <CategoryIndex entries={entries} />
      <section className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 pt-16 md:px-8">
        <h2 className="text-2xl font-semibold tracking-tight font-stretch-expanded">
          Baru ditambahkan
        </h2>
        {newest.length > 0 ? (
          <>
            <ProductGrid products={newest} />
            <Link
              to="/produk"
              className="self-start py-2 underline underline-offset-4"
            >
              Lihat semua produk
            </Link>
          </>
        ) : (
          <p>Belum ada produk yang dijual. Silakan kembali lagi nanti.</p>
        )}
      </section>
    </>
  );
}
