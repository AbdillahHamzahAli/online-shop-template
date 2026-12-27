import {
  data,
  Link,
  type ShouldRevalidateFunctionArgs,
  useLocation,
  useSearchParams,
} from "react-router";
import { BackToCatalog } from "~/components/store/back-to-catalog";
import { AddToCart } from "~/components/store/cart/add-to-cart";
import { Gallery } from "~/components/store/gallery";
import { Price } from "~/components/store/price";
import { VariantPicker } from "~/components/store/variant-picker";
import { storeSearch } from "~/lib/catalog/store-search";
import { findStoreProduct } from "~/lib/catalog/storefront.server";
import { firstChoice } from "~/lib/catalog/variant-choice";
import { formatNumber } from "~/lib/format";
import { dbContext } from "~/lib/server/context.server";
import type { Route } from "./+types/product";

/** From this stock down, shoppers see how many are left. */
const LOW_STOCK = 5;

export async function loader({ params, context }: Route.LoaderArgs) {
  const product = await findStoreProduct(context.get(dbContext), params.slug);
  if (!product) throw data(null, { status: 404 });
  return { product };
}

/** Choosing a variant only changes the query string, not the data. */
export function shouldRevalidate(args: ShouldRevalidateFunctionArgs) {
  const { currentUrl, nextUrl, defaultShouldRevalidate } = args;
  const isVariantChange =
    currentUrl.pathname === nextUrl.pathname &&
    currentUrl.search !== nextUrl.search;
  return !isVariantChange && defaultShouldRevalidate;
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: "Toko Online" }];
  const { name, description } = loaderData.product;
  return [
    { title: `${name} | Toko Online` },
    {
      name: "description",
      content: description.replace(/\s+/g, " ").slice(0, 160) || name,
    },
  ];
}

export default function Product({ loaderData }: Route.ComponentProps) {
  const { product } = loaderData;
  const { name, description, category, variants, images, optionNames } =
    product;
  const [searchParams, setSearchParams] = useSearchParams();
  const { state } = useLocation();
  const sku = searchParams.get("variant");
  const variant =
    variants.find((candidate) => candidate.sku === sku) ??
    firstChoice(variants);
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 pt-6 md:px-8 md:pt-8">
      <BackToCatalog />
      <div className="grid items-start gap-x-16 gap-y-8 md:grid-cols-2">
        <Gallery
          key={variant.id}
          images={images}
          variantId={variant.id}
          productName={name}
        />
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-4">
            {category && (
              <Link
                to={{
                  pathname: "/products",
                  search: storeSearch({ categorySlug: category.slug }),
                }}
                className="self-start text-sm underline underline-offset-4"
              >
                {category.name}
              </Link>
            )}
            <h1 className="text-3xl leading-tight font-semibold tracking-tight wrap-anywhere text-balance font-stretch-expanded lg:text-4xl">
              {name}
            </h1>
            <div role="status" className="flex flex-col gap-1">
              <Price
                price={variant.price}
                compareAtPrice={variant.compareAtPrice}
                className="text-2xl"
              />
              <p className="text-sm">{describeStock(variant.stock)}</p>
            </div>
          </div>
          <VariantPicker
            optionNames={optionNames}
            variants={variants}
            current={variant}
            onChange={({ sku }) =>
              setSearchParams(
                { variant: sku },
                { replace: true, preventScrollReset: true, state },
              )
            }
          />
          <AddToCart
          key={variant.id}
          variant={variant}
          productName={name}
        />
          {description && (
            <section className="flex flex-col gap-3">
              <h2 className="font-semibold">Description</h2>
              <p className="max-w-prose leading-relaxed wrap-anywhere whitespace-pre-line">
                {description}
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function describeStock(stock: number): string {
  if (stock === 0) return "Sold out";
  return stock <= LOW_STOCK
    ? `Only ${formatNumber(stock)} left`
    : "In stock";
}
