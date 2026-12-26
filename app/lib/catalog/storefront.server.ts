import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  min,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { Db } from "~/db/client.server";
import { category, product, productImage, productVariant } from "~/db/schema";
import { SORT_ORDERS } from "~/lib/store-search";
import { contains } from "./contains.server";

const PAGE_SIZE = 24;

/** What shoppers may see. An active product always has an active variant. */
const isVisible = eq(product.status, "active");

/** Reads the URL of the store's product list. Invalid values count as not set. */
export const storeFilters = z
  .object({
    q: z.string().trim().max(100).catch(""),
    kategori: z.string().catch(""),
    urut: z.enum(SORT_ORDERS).catch("terbaru"),
    halaman: z.coerce.number().int().min(1).catch(1),
  })
  .transform(({ q, kategori, urut, halaman }) => ({
    q,
    categorySlug: kategori,
    sort: urut,
    page: halaman,
  }));

export type StoreFilters = z.output<typeof storeFilters>;

/** One page of visible products. A page past the end gives the last page. */
export async function listStoreProducts(db: Db, filters: StoreFilters) {
  const where = matches(db, filters);
  const total = await db.$count(product, where);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filters.page, pageCount);
  const products = await findCards(db, {
    where,
    orderBy: sortOrder(db, filters.sort),
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  return { products, total, page, pageCount };
}

export function listNewestProducts(db: Db, limit: number) {
  return findCards(db, {
    where: isVisible,
    orderBy: sortOrder(db, "terbaru"),
    limit,
  });
}

export type StoreProductCard = Awaited<ReturnType<typeof findCards>>[number];

type CardQuery = {
  where: SQL | undefined;
  orderBy: SQL[];
  limit: number;
  offset?: number;
};

async function findCards(db: Db, query: CardQuery) {
  const rows = await db.query.product.findMany({
    ...query,
    columns: { id: true, name: true, slug: true },
    with: {
      variants: {
        columns: { price: true, compareAtPrice: true, stock: true },
        where: eq(productVariant.isActive, true),
        orderBy: [asc(productVariant.price)],
      },
      images: {
        columns: { r2Key: true, alt: true },
        orderBy: [asc(productImage.position), asc(productImage.createdAt)],
        limit: 1,
      },
    },
  });
  return rows.map(({ variants, images, ...row }) => ({
    ...row,
    image: images[0],
    price: variants[0].price,
    compareAtPrice: variants[0].compareAtPrice,
    hasOtherPrices: variants[0].price !== variants.at(-1)!.price,
    isSoldOut: variants.every(({ stock }) => stock === 0),
  }));
}

function sortOrder(db: Db, sort: StoreFilters["sort"]): SQL[] {
  const newestFirst = [desc(product.createdAt), desc(product.id)];
  if (sort === "terbaru") return newestFirst;
  const lowestPrice = sql`${db
    .select({ price: min(productVariant.price) })
    .from(productVariant)
    .where(
      and(
        eq(productVariant.productId, product.id),
        eq(productVariant.isActive, true),
      ),
    )}`;
  return [
    sort === "termurah" ? asc(lowestPrice) : desc(lowestPrice),
    ...newestFirst,
  ];
}

/** Every word must be in the product name or in its category name. */
function matches(db: Db, { q, categorySlug }: StoreFilters): SQL | undefined {
  const inCategory = (condition: SQL) =>
    inArray(
      product.categoryId,
      db.select({ id: category.id }).from(category).where(condition),
    );
  return and(
    isVisible,
    categorySlug ? inCategory(eq(category.slug, categorySlug)) : undefined,
    ...q
      .split(/\s+/)
      .filter(Boolean)
      .map((word) =>
        or(
          contains(product.name, word),
          inCategory(contains(category.name, word)),
        ),
      ),
  );
}

/** Categories with at least one visible product, by name. */
export function listStoreCategories(db: Db) {
  return db
    .select({
      name: category.name,
      slug: category.slug,
      productCount: count(product.id),
    })
    .from(category)
    .innerJoin(product, and(eq(product.categoryId, category.id), isVisible))
    .groupBy(category.id)
    .orderBy(asc(category.name));
}

export type StoreCategory = Awaited<
  ReturnType<typeof listStoreCategories>
>[number];

/** The main image of the newest product with an image, by category slug. */
export async function listCategoryCovers(db: Db) {
  const rows = await db
    .selectDistinctOn([category.id], {
      slug: category.slug,
      r2Key: productImage.r2Key,
    })
    .from(category)
    .innerJoin(product, and(eq(product.categoryId, category.id), isVisible))
    .innerJoin(productImage, eq(productImage.productId, product.id))
    .orderBy(
      category.id,
      desc(product.createdAt),
      desc(product.id),
      asc(productImage.position),
      asc(productImage.createdAt),
    );
  return new Map(rows.map(({ slug, r2Key }) => [slug, r2Key]));
}

/** A visible product with what its page shows, or undefined. */
export function findStoreProduct(db: Db, slug: string) {
  return db.query.product.findFirst({
    columns: {
      id: true,
      name: true,
      slug: true,
      description: true,
      optionNames: true,
    },
    with: {
      category: { columns: { name: true, slug: true } },
      variants: {
        columns: {
          id: true,
          sku: true,
          options: true,
          price: true,
          compareAtPrice: true,
          stock: true,
        },
        where: eq(productVariant.isActive, true),
        orderBy: [asc(productVariant.createdAt), asc(productVariant.id)],
      },
      images: {
        columns: { id: true, variantId: true, r2Key: true, alt: true },
        orderBy: [asc(productImage.position), asc(productImage.createdAt)],
      },
    },
    where: and(isVisible, eq(product.slug, slug)),
  });
}

export type StoreProduct = NonNullable<
  Awaited<ReturnType<typeof findStoreProduct>>
>;
