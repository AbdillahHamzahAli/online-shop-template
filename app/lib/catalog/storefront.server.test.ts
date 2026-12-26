import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { category, product, productImage, productVariant } from "~/db/schema";
import { createTestDb } from "~/test/db.server";
import {
  findStoreProduct,
  listCategoryCovers,
  listNewestProducts,
  listStoreCategories,
  listStoreProducts,
  storeFilters,
} from "./storefront.server";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});

beforeEach(async () => {
  await db.delete(product);
  await db.delete(category);
});

async function addCategory(name: string) {
  const [row] = await db
    .insert(category)
    .values({ name, slug: name.toLowerCase() })
    .returning();
  return row.id;
}

let day = 0;

type VariantValues = Partial<typeof productVariant.$inferInsert>;

/** Each product is newer than the one before. */
async function addProduct(
  slug: string,
  values: Partial<typeof product.$inferInsert> = {},
  variants: VariantValues[] = [{}],
) {
  const [{ id }] = await db
    .insert(product)
    .values({
      name: slug,
      slug,
      status: "active",
      createdAt: new Date(Date.UTC(2026, 0, ++day)),
      ...values,
    })
    .returning();
  for (const [index, variant] of variants.entries()) {
    await db.insert(productVariant).values({
      productId: id,
      sku: `${slug}-${index}`,
      options: { Size: String(index) },
      price: 1000,
      stock: 1,
      weightGrams: 100,
      ...variant,
    });
  }
  return id;
}

async function addImage(productId: string, r2Key: string, position = 0) {
  await db.insert(productImage).values({ productId, r2Key, position });
}

/** List products the way the page does, from a query string. */
async function list(search = "") {
  const params = Object.fromEntries(new URLSearchParams(search));
  return listStoreProducts(db, storeFilters.parse(params));
}

async function listSlugs(search = "") {
  return (await list(search)).products.map(({ slug }) => slug);
}

describe("what shoppers can see", () => {
  it("hides drafts and archived products everywhere", async () => {
    const categoryId = await addCategory("Mouse");
    for (const status of ["draft", "archived"] as const) {
      const id = await addProduct(status, { status, categoryId });
      await addImage(id, `${status}.png`);
      expect(await findStoreProduct(db, status)).toBeUndefined();
    }
    expect(await list()).toMatchObject({ products: [], total: 0 });
    expect(await listNewestProducts(db, 5)).toEqual([]);
    expect(await listStoreCategories(db)).toEqual([]);
    expect(await listCategoryCovers(db)).toEqual(new Map());
  });

  it("leaves inactive variants out of prices, stock, and the page", async () => {
    await addProduct("mouse", {}, [
      { price: 500, isActive: false, stock: 9 },
      { price: 2000, stock: 0 },
    ]);
    const { products } = await list();
    expect(products[0]).toMatchObject({
      price: 2000,
      hasOtherPrices: false,
      isSoldOut: true,
    });
    const found = await findStoreProduct(db, "mouse");
    expect(found?.variants.map(({ sku }) => sku)).toEqual(["mouse-1"]);
  });
});

describe("listStoreProducts", () => {
  it("shows the lowest price with its own strikethrough price", async () => {
    await addProduct("mouse", {}, [
      { price: 3000, compareAtPrice: 9000 },
      { price: 2000, compareAtPrice: 2500, stock: 0 },
    ]);
    expect((await list()).products[0]).toMatchObject({
      price: 2000,
      compareAtPrice: 2500,
      hasOtherPrices: true,
      isSoldOut: false,
    });
  });

  it("sorts by date or by the lowest active price", async () => {
    await addProduct("middle", {}, [{ price: 2000 }]);
    await addProduct("cheap", {}, [{ price: 9000 }, { price: 1000 }]);
    await addProduct("costly", {}, [
      { price: 3000 },
      { price: 1, isActive: false },
    ]);
    expect(await listSlugs()).toEqual(["costly", "cheap", "middle"]);
    expect(await listSlugs("urut=termurah")).toEqual([
      "cheap",
      "middle",
      "costly",
    ]);
    expect(await listSlugs("urut=termahal")).toEqual([
      "costly",
      "middle",
      "cheap",
    ]);
  });

  it("finds products by words in the product or category name", async () => {
    const categoryId = await addCategory("Mouse");
    await addProduct("a", { name: "Keychron M6 Wireless", categoryId });
    await addProduct("b", { name: "Keychron K7 100%" });
    expect(await listSlugs("q=mouse+keychron")).toEqual(["a"]);
    expect(await listSlugs("q=KEYCHRON")).toEqual(["b", "a"]);
    expect(await listSlugs("q=100%25")).toEqual(["b"]);
    expect(await listSlugs("q=_")).toEqual([]);
  });

  it("filters by category, with no products for an unknown one", async () => {
    const categoryId = await addCategory("Mouse");
    await addProduct("a", { categoryId });
    await addProduct("b");
    expect(await listSlugs("kategori=mouse")).toEqual(["a"]);
    expect(await listSlugs("kategori=unknown")).toEqual([]);
  });

  it("splits into pages and ignores invalid values", async () => {
    for (let i = 0; i < 25; i++) await addProduct(`p${i}`);
    expect(await listSlugs("halaman=2")).toEqual(["p0"]);
    expect(await list("halaman=99")).toMatchObject({ page: 2, pageCount: 2 });
    expect(await list("halaman=x&urut=x")).toMatchObject({ page: 1 });
  });
});

it("counts visible products per category and picks the newest cover", async () => {
  const mouse = await addCategory("Mouse");
  const keyboard = await addCategory("Keyboard");
  await addImage(await addProduct("old", { categoryId: mouse }), "old.png");
  const newer = await addProduct("newer", { categoryId: mouse });
  await addImage(newer, "second.png", 1);
  await addImage(newer, "main.png", 0);
  await addProduct("no-image", { categoryId: mouse });
  await addProduct("k", { categoryId: keyboard });

  expect(await listStoreCategories(db)).toEqual([
    { name: "Keyboard", slug: "keyboard", productCount: 1 },
    { name: "Mouse", slug: "mouse", productCount: 3 },
  ]);
  expect(await listCategoryCovers(db)).toEqual(new Map([["mouse", "main.png"]]));
});
