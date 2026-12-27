import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { category, product, productImage, productVariant } from "~/db/schema";
import {
  createProduct,
  deleteProduct,
  listProducts,
  type ProductStatus,
  productFilters,
  productForm,
  setProductStatus,
  updateProduct,
} from "~/lib/catalog/products.server";
import { parseForm } from "~/lib/form";
import { createTestDb } from "~/test/db.server";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});

beforeEach(async () => {
  await db.delete(product);
  await db.delete(category);
});

async function addProduct(
  slug: string,
  values: Partial<typeof product.$inferInsert> = {},
) {
  const [row] = await db
    .insert(product)
    .values({ name: slug, slug, ...values })
    .returning();
  return row;
}

async function addVariant(
  productId: string,
  sku: string,
  values: Partial<typeof productVariant.$inferInsert> = {},
) {
  await db.insert(productVariant).values({
    productId,
    sku,
    options: { Sku: sku },
    price: 1000,
    weightGrams: 100,
    ...values,
  });
}

function findProduct(id: string) {
  return db.query.product.findFirst({ where: eq(product.id, id) });
}

/** List products the way the page does, from a query string. */
function list(search = "") {
  const params = Object.fromEntries(new URLSearchParams(search));
  return listProducts(db, productFilters.parse(params));
}

async function listedSlugs(search: string) {
  const { products } = await list(search);
  return products.map(({ name }) => name).sort();
}

describe("listProducts", () => {
  it("shows prices and stock of active variants and the first image", async () => {
    const [shirts] = await db
      .insert(category)
      .values({ name: "Shirts", slug: "shirts" })
      .returning();
    const shirt = await addProduct("shirt", { categoryId: shirts.id });
    await addVariant(shirt.id, "S", { price: 90_000, stock: 2 });
    await addVariant(shirt.id, "M", { price: 120_000, stock: 5 });
    await addVariant(shirt.id, "L", { price: 5, stock: 100, isActive: false });
    await db.insert(productImage).values([
      { productId: shirt.id, r2Key: "second", position: 1 },
      { productId: shirt.id, r2Key: "first", position: 0 },
    ]);

    expect((await list()).products).toEqual([
      {
        id: shirt.id,
        name: "shirt",
        status: "draft",
        categoryName: "Shirts",
        imageKey: "first",
        offer: { minPrice: 90_000, maxPrice: 120_000, stock: 7 },
      },
    ]);
  });

  it("has no price or image for a product without them", async () => {
    await addProduct("mug");
    expect((await list()).products).toMatchObject([
      { name: "mug", offer: null },
    ]);
    expect((await list()).products[0].imageKey).toBeUndefined();
  });

  it("searches names and SKUs, ignoring case", async () => {
    const shirt = await addProduct("Blue Shirt");
    await addVariant(shirt.id, "KP-01");
    await addVariant(shirt.id, "KP-02");
    await addProduct("Red Mug");

    expect(await listedSlugs("q=SHIRT")).toEqual(["Blue Shirt"]);
    expect(await listedSlugs("q=kp-0")).toEqual(["Blue Shirt"]);
    expect(await listedSlugs("q=+red+")).toEqual(["Red Mug"]);
    expect(await listedSlugs("q=green")).toEqual([]);
  });

  it.each([
    ["%", "50% wool"],
    ["_", "snake_case"],
    ["\\", "back\\slash"],
  ])("finds %j as an ordinary character", async (character, name) => {
    for (const other of ["50% wool", "snake_case", "back\\slash", "plain"]) {
      await addProduct(other);
    }
    expect(await listedSlugs(`q=${encodeURIComponent(character)}`)).toEqual([
      name,
    ]);
  });

  it("filters by status and category", async () => {
    const [hats] = await db
      .insert(category)
      .values({ name: "Hats", slug: "hats" })
      .returning();
    await addProduct("cap", { categoryId: hats.id, status: "archived" });
    await addProduct("beanie", { categoryId: hats.id });
    await addProduct("mug", { status: "archived" });

    expect(await listedSlugs("status=archived")).toEqual(["cap", "mug"]);
    expect(await listedSlugs(`category=${hats.id}`)).toEqual(["beanie", "cap"]);
    expect(await listedSlugs("category=none")).toEqual(["mug"]);
    expect(await listedSlugs(`category=${hats.id}&status=draft&q=EAN`)).toEqual(
      ["beanie"],
    );
  });

  it("ignores filters it does not understand", async () => {
    await addProduct("mug");
    expect(await listedSlugs("status=&category=x&page=-1")).toEqual(["mug"]);
  });

  it("splits products over pages, newest first", async () => {
    await db.insert(product).values(
      Array.from({ length: 21 }, (_, i) => ({
        name: `p${i}`,
        slug: `p${i}`,
        createdAt: new Date(2026, 0, i + 1),
      })),
    );

    const first = await list();
    expect(first).toMatchObject({ total: 21, page: 1, pageCount: 2 });
    expect(first.products).toHaveLength(20);
    expect(first.products[0].name).toBe("p20");

    const last = await list("page=2");
    expect(last.products.map(({ name }) => name)).toEqual(["p0"]);
    expect(await list("page=999")).toEqual(last);
    expect(await list("page=999&q=nothing")).toMatchObject({
      products: [],
      page: 1,
      pageCount: 1,
    });
  });
});

describe("saving a product", () => {
  const input = {
    name: "Mug",
    slug: "mug",
    description: "Holds coffee.",
    categoryId: null,
  };
  const slugError = {
    ok: false,
    fieldErrors: { slug: [expect.any(String)] },
  };

  it("reads no category from an empty field", () => {
    const formData = new FormData();
    for (const [name, value] of Object.entries(input)) {
      formData.set(name, value ?? "");
    }
    expect(parseForm(productForm, formData)).toEqual({ ok: true, data: input });
  });

  it("creates a draft", async () => {
    const result = await createProduct(db, input);
    if (!result.ok) throw new Error("expected the product to be created");
    expect(await findProduct(result.productId)).toMatchObject({
      ...input,
      status: "draft",
    });
  });

  it("updates a product without touching its status", async () => {
    const { id } = await addProduct("cup", { status: "archived" });
    expect(await updateProduct(db, id, input)).toMatchObject({ ok: true });
    expect(await findProduct(id)).toMatchObject({
      ...input,
      status: "archived",
    });
  });

  it("returns a slug error for a taken slug", async () => {
    await addProduct("mug");
    const cup = await addProduct("cup");
    expect(await createProduct(db, input)).toMatchObject(slugError);
    expect(await updateProduct(db, cup.id, input)).toMatchObject(slugError);
    expect(await findProduct(cup.id)).toMatchObject({ slug: "cup" });
  });

  it("returns a category error when the category was deleted", async () => {
    const { id } = await addProduct("cup");
    const stale = { ...input, categoryId: crypto.randomUUID() };
    const categoryError = {
      ok: false,
      fieldErrors: { categoryId: [expect.any(String)] },
    };
    expect(await createProduct(db, stale)).toMatchObject(categoryError);
    expect(await updateProduct(db, id, stale)).toMatchObject(categoryError);
  });

  it("reports a product that no longer exists", async () => {
    expect(
      await updateProduct(db, crypto.randomUUID(), input),
    ).toMatchObject({ ok: false, formError: expect.any(String) });
  });
});

describe("setProductStatus", () => {
  it("refuses to activate a product without an active variant", async () => {
    const { id } = await addProduct("shirt");
    const other = await addProduct("mug");
    await addVariant(other.id, "MUG");
    const refused = { ok: false, formError: expect.any(String) };

    expect(await setProductStatus(db, id, "active")).toMatchObject(refused);
    await addVariant(id, "S", { isActive: false });
    expect(await setProductStatus(db, id, "active")).toMatchObject(refused);
    expect(await findProduct(id)).toMatchObject({ status: "draft" });

    await addVariant(id, "M");
    expect(await setProductStatus(db, id, "active")).toMatchObject({
      ok: true,
    });
    expect(await findProduct(id)).toMatchObject({ status: "active" });
  });

  it.each<ProductStatus>(["draft", "archived"])(
    "moves a product without variants to %s",
    async (status) => {
      const { id } = await addProduct("shirt", { status: "active" });
      expect(await setProductStatus(db, id, status)).toMatchObject({
        ok: true,
      });
      expect(await findProduct(id)).toMatchObject({ status });
    },
  );

  it("reports a product that no longer exists", async () => {
    expect(
      await setProductStatus(db, crypto.randomUUID(), "archived"),
    ).toMatchObject({ ok: false, formError: expect.any(String) });
  });
});

describe("deleteProduct", () => {
  function fakeBucket(keys: string[]) {
    const objects = new Set(keys);
    return {
      objects,
      delete: async (removed: string | string[]) => {
        for (const key of [removed].flat()) objects.delete(key);
      },
    };
  }

  async function addProductWithImages(status: ProductStatus) {
    const row = await addProduct("shirt", { status });
    await addVariant(row.id, "S");
    await db.insert(productImage).values([
      { productId: row.id, r2Key: "a", position: 0 },
      { productId: row.id, r2Key: "b", position: 1 },
    ]);
    return row;
  }

  it("deletes a draft with its variants and image files", async () => {
    const { id } = await addProductWithImages("draft");
    const bucket = fakeBucket(["a", "b", "other"]);

    expect(await deleteProduct(db, bucket, id)).toMatchObject({ ok: true });
    expect(await findProduct(id)).toBeUndefined();
    expect(await db.$count(productVariant)).toBe(0);
    expect(await db.$count(productImage)).toBe(0);
    expect([...bucket.objects]).toEqual(["other"]);

    // Submitting twice is harmless.
    expect(await deleteProduct(db, bucket, id)).toMatchObject({ ok: true });
  });

  it.each<ProductStatus>(["active", "archived"])(
    "refuses to delete a product that is %s",
    async (status) => {
      const { id } = await addProductWithImages(status);
      const bucket = fakeBucket(["a", "b"]);

      expect(await deleteProduct(db, bucket, id)).toMatchObject({
        ok: false,
        formError: expect.any(String),
      });
      expect(await findProduct(id)).toBeDefined();
      expect(bucket.objects.size).toBe(2);
    },
  );

  it("succeeds when only the file cleanup fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await addProductWithImages("draft");
    const productsAtCleanup: number[] = [];
    const bucket = {
      delete: async () => {
        productsAtCleanup.push(await db.$count(product));
        throw new Error("R2 is down");
      },
    };

    expect(await deleteProduct(db, bucket, id)).toMatchObject({ ok: true });
    // The row was already gone when the files were removed.
    expect(productsAtCleanup).toEqual([0]);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
