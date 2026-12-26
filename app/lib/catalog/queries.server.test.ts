import { expect, it } from "vitest";
import { product, productVariant } from "~/db/schema";
import { createTestDb } from "~/test/db.server";
import { findProduct, getCatalogCounts } from "./queries.server";

it("counts products, active products, and active variants without stock", async () => {
  const db = await createTestDb();
  expect(await getCatalogCounts(db)).toEqual({
    products: 0,
    activeProducts: 0,
    outOfStockVariants: 0,
  });

  const [shirt] = await db
    .insert(product)
    .values([
      { name: "Shirt", slug: "shirt", status: "active" },
      { name: "Hat", slug: "hat" },
    ])
    .returning();
  const variant = { productId: shirt.id, price: 1000, weightGrams: 100 };
  await db.insert(productVariant).values([
    { ...variant, sku: "S", options: { Size: "S" }, stock: 0 },
    { ...variant, sku: "M", options: { Size: "M" }, stock: 3 },
    { ...variant, sku: "L", options: { Size: "L" }, stock: 0, isActive: false },
  ]);

  expect(await getCatalogCounts(db)).toEqual({
    products: 2,
    activeProducts: 1,
    outOfStockVariants: 1,
  });
  expect(await findProduct(db, shirt.id)).toMatchObject({ name: "Shirt" });
  expect(await findProduct(db, crypto.randomUUID())).toBeUndefined();
});
