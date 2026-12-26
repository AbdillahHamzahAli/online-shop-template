import { and, eq } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { product, productVariant } from "~/db/schema";

/** Only active variants count. */
export function countOutOfStockVariants(db: Db) {
  return db.$count(
    productVariant,
    and(eq(productVariant.isActive, true), eq(productVariant.stock, 0)),
  );
}

export function findProduct(db: Db, productId: string) {
  return db.query.product.findFirst({ where: eq(product.id, productId) });
}
