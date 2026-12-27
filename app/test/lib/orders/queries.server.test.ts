import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { productImage, productVariant } from "~/db/schema";
import { findOrder } from "~/lib/orders/queries.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});

async function findImage(orderId: string) {
  return (await findOrder(db, orderId))!.items[0].image;
}

it("shows the photo of the variant, or else the first of the product", async () => {
  const { order, variant } = await createTestOrder(db);
  const { id: variantId, productId } = variant;
  expect(await findImage(order.id)).toBeUndefined();

  await db.insert(productImage).values([
    { productId, r2Key: "second", alt: "Second", position: 1 },
    { productId, r2Key: "first", alt: "First", position: 0 },
  ]);
  expect(await findImage(order.id)).toEqual({ r2Key: "first", alt: "First" });

  await db
    .insert(productImage)
    .values({ productId, variantId, r2Key: "own", alt: "Own", position: 2 });
  expect(await findImage(order.id)).toEqual({ r2Key: "own", alt: "Own" });
});

it("still finds an order whose variant was deleted", async () => {
  const { order, variant } = await createTestOrder(db);
  await db.delete(productVariant).where(eq(productVariant.id, variant.id));
  expect(await findOrder(db, order.id)).toMatchObject({
    items: [{ productName: "Test product", variantId: null, image: undefined }],
  });
});
