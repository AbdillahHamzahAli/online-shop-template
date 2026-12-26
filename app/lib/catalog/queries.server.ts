import { and, eq } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { product, productVariant } from "~/db/schema";

/** Counts for the dashboard. Out of stock only counts active variants. */
export async function getCatalogCounts(db: Db) {
  const [products, activeProducts, outOfStockVariants] = await Promise.all([
    db.$count(product),
    db.$count(product, eq(product.status, "active")),
    db.$count(
      productVariant,
      and(eq(productVariant.isActive, true), eq(productVariant.stock, 0)),
    ),
  ]);
  return { products, activeProducts, outOfStockVariants };
}

export function findProduct(db: Db, productId: string) {
  return db.query.product.findFirst({ where: eq(product.id, productId) });
}
