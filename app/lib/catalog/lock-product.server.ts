import { eq } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { product } from "~/db/schema";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Lock the product until the transaction ends. Every write that relies on or
 * changes its status, option names, set of variants, or image order takes this
 * lock first. That is what keeps an active variant on every active product.
 */
export async function lockProduct(tx: Tx, productId: string) {
  const [locked] = await tx
    .select({ status: product.status, optionNames: product.optionNames })
    .from(product)
    .where(eq(product.id, productId))
    .for("update");
  return locked;
}
