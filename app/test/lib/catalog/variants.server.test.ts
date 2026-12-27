import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { product } from "~/db/schema";
import {
  adjustStock,
  createVariant,
  deleteVariant,
  listVariants,
  MAX_INTEGER,
  setOptionNames,
  updateVariant,
} from "~/lib/catalog/variants.server";
import { createTestDb } from "~/test/db.server";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

let count = 0;
async function addProduct(values: Partial<typeof product.$inferInsert> = {}) {
  const slug = `product-${++count}`;
  const [row] = await db
    .insert(product)
    .values({ name: slug, slug, ...values })
    .returning();
  return row.id;
}

function input(options: Record<string, string>, overrides = {}) {
  return {
    optionNames: Object.keys(options),
    optionValues: Object.values(options),
    sku: `SKU-${++count}`,
    price: 150_000,
    compareAtPrice: null,
    weightGrams: 250,
    isActive: true,
    stock: 0,
    ...overrides,
  };
}

async function addVariant(
  productId: string,
  options: Record<string, string> = {},
  overrides = {},
) {
  const values = input(options, overrides);
  expect(await createVariant(db, productId, values)).toMatchObject({
    ok: true,
  });
  const variants = await listVariants(db, productId);
  return variants.find((v) => v.sku === values.sku)!;
}

const colorSize = { optionNames: ["Size", "Color"] };
const lastActive = expect.stringContaining("at least one active variant");

describe("option names", () => {
  it("change until the first variant exists, and again after the last is gone", async () => {
    const id = await addProduct();
    const names = async () =>
      (await db.query.product.findFirst({ where: eq(product.id, id) }))
        ?.optionNames;

    expect(await setOptionNames(db, id, ["Size", "Color"])).toMatchObject({
      ok: true,
    });
    const variant = await addVariant(id, { Size: "M", Color: "Black" });
    expect(await setOptionNames(db, id, ["Color"])).toMatchObject({
      ok: false,
      formError: expect.any(String),
    });
    expect(await names()).toEqual(["Size", "Color"]);

    await deleteVariant(db, id, variant.id);
    expect(await setOptionNames(db, id, [])).toMatchObject({ ok: true });
    expect(await names()).toEqual([]);
  });

  it("refuse a variant from a form with outdated names or order", async () => {
    const id = await addProduct(colorSize);
    const outdated: Record<string, string>[] = [
      {},
      { Size: "M" },
      { Color: "Black", Size: "M" },
      { Size: "M", Material: "Cotton" },
    ];
    for (const options of outdated) {
      expect(await createVariant(db, id, input(options))).toMatchObject({
        ok: false,
        formError: expect.any(String),
      });
    }
    expect(await listVariants(db, id)).toEqual([]);
  });
});

describe("creating and editing", () => {
  it("stores every field, and an edit leaves stock alone", async () => {
    const id = await addProduct(colorSize);
    const variant = await addVariant(
      id,
      { Size: "M", Color: "Black" },
      { stock: 7 },
    );
    expect(variant).toMatchObject({
      options: { Size: "M", Color: "Black" },
      price: 150_000,
      compareAtPrice: null,
      weightGrams: 250,
      isActive: true,
      stock: 7,
    });

    const edited = input(
      { Size: "L", Color: "White" },
      {
        sku: "NEW",
        price: 90_000,
        compareAtPrice: 100_000,
        weightGrams: 300,
        stock: 99,
      },
    );
    expect(await updateVariant(db, id, variant.id, edited)).toMatchObject({
      ok: true,
    });
    expect(await listVariants(db, id)).toEqual([
      {
        id: variant.id,
        options: { Size: "L", Color: "White" },
        sku: "NEW",
        price: 90_000,
        compareAtPrice: 100_000,
        weightGrams: 300,
        isActive: true,
        stock: 7,
      },
    ]);
  });

  it("allows one variant when the product has no options", async () => {
    const id = await addProduct();
    expect((await addVariant(id)).options).toEqual({});
    expect(await createVariant(db, id, input({}))).toMatchObject({
      ok: false,
      formError: expect.any(String),
    });
    expect(await listVariants(db, id)).toHaveLength(1);
  });

  it("reports a SKU that another product uses", async () => {
    const other = await addVariant(await addProduct());
    const id = await addProduct(colorSize);
    const variant = await addVariant(id, { Size: "M", Color: "Black" });
    const taken = input({ Size: "L", Color: "Black" }, { sku: other.sku });
    const error = { ok: false, fieldErrors: { sku: [expect.any(String)] } };

    expect(await createVariant(db, id, taken)).toEqual(error);
    expect(await updateVariant(db, id, variant.id, taken)).toEqual(error);
  });

  it("reports options that another variant has, in any letter case", async () => {
    const id = await addProduct(colorSize);
    await addVariant(id, { Size: "M", Color: "Black" });
    const other = await addVariant(id, { Size: "L", Color: "Black" });
    const error = {
      ok: false,
      fieldErrors: { optionValues: [expect.any(String)] },
    };

    for (const options of [
      { Size: "M", Color: "Black" },
      { Size: "m", Color: "black" },
    ]) {
      expect(await createVariant(db, id, input(options))).toEqual(error);
      expect(await updateVariant(db, id, other.id, input(options))).toEqual(
        error,
      );
    }
    expect(await listVariants(db, id)).toHaveLength(2);
  });

  it("keeps one spelling per option value", async () => {
    const id = await addProduct(colorSize);
    const m = await addVariant(id, { Size: "M", Color: "black" });
    const l = await addVariant(id, { Size: "L", Color: "BLACK" });
    expect(l.options.Color).toBe("black");
    const otherId = await addProduct(colorSize);
    await addVariant(otherId, { Size: "M", Color: "black" });

    const corrected = input({ Size: "M", Color: "Black" });
    expect(await updateVariant(db, id, m.id, corrected)).toMatchObject({
      ok: true,
    });
    const colors = async (productId: string) =>
      (await listVariants(db, productId)).map((v) => v.options.Color);
    expect(await colors(id)).toEqual(["Black", "Black"]);
    expect(await colors(otherId)).toEqual(["black"]);
  });

  it("creates only one of two identical variants sent at the same time", async () => {
    const id = await addProduct(colorSize);
    const results = await Promise.all([
      createVariant(db, id, input({ Size: "M", Color: "Black" })),
      createVariant(db, id, input({ Size: "M", Color: "black" })),
    ]);
    expect(results.map((r) => r.ok).sort()).toEqual([false, true]);
  });
});

describe("stock", () => {
  it("counts every one of several concurrent changes", async () => {
    const id = await addProduct();
    const variant = await addVariant(id, {}, { stock: 10 });
    await Promise.all([
      adjustStock(db, id, variant.id, 5),
      adjustStock(db, id, variant.id, -3),
      adjustStock(db, id, variant.id, 20),
    ]);
    expect((await listVariants(db, id))[0].stock).toBe(32);
  });

  it("can be emptied but never goes below zero", async () => {
    const id = await addProduct();
    const variant = await addVariant(id, {}, { stock: 3 });
    expect(await adjustStock(db, id, variant.id, -4)).toEqual({
      ok: false,
      fieldErrors: { quantity: ["Cannot remove 4. Stock left: 3."] },
    });
    expect(await adjustStock(db, id, variant.id, -3)).toMatchObject({
      ok: true,
    });
    expect((await listVariants(db, id))[0].stock).toBe(0);
  });

  it("lets only one of two concurrent removals take the last items", async () => {
    const id = await addProduct();
    const variant = await addVariant(id, {}, { stock: 5 });
    const results = await Promise.all([
      adjustStock(db, id, variant.id, -4),
      adjustStock(db, id, variant.id, -4),
    ]);
    expect(results.map((r) => r.ok).sort()).toEqual([false, true]);
    expect((await listVariants(db, id))[0].stock).toBe(1);
  });

  it("refuses a change above what the column can hold", async () => {
    const id = await addProduct();
    const variant = await addVariant(id, {}, { stock: 1 });
    expect(await adjustStock(db, id, variant.id, MAX_INTEGER)).toMatchObject({
      ok: false,
      fieldErrors: { quantity: [expect.any(String)] },
    });
    expect(
      await adjustStock(db, id, variant.id, MAX_INTEGER - 1),
    ).toMatchObject({ ok: true });
    expect((await listVariants(db, id))[0].stock).toBe(MAX_INTEGER);
  });
});

describe("the last active variant", () => {
  it("of an active product cannot be deleted or deactivated", async () => {
    const id = await addProduct({ ...colorSize, status: "active" });
    const black = { Size: "M", Color: "Black" };
    const only = await addVariant(id, black);
    const spare = await addVariant(
      id,
      { Size: "L", Color: "Black" },
      { isActive: false },
    );

    expect(await deleteVariant(db, id, only.id)).toEqual({
      ok: false,
      formError: lastActive,
    });
    expect(
      await updateVariant(db, id, only.id, input(black, { isActive: false })),
    ).toEqual({ ok: false, fieldErrors: { isActive: [lastActive] } });
    expect(await deleteVariant(db, id, spare.id)).toMatchObject({ ok: true });

    await addVariant(id, { Size: "XL", Color: "Black" });
    expect(await deleteVariant(db, id, only.id)).toMatchObject({ ok: true });
  });

  it("survives two concurrent requests that each remove one of two", async () => {
    const id = await addProduct({ ...colorSize, status: "active" });
    const m = await addVariant(id, { Size: "M", Color: "Black" });
    const l = await addVariant(id, { Size: "L", Color: "Black" });
    const results = await Promise.all([
      deleteVariant(db, id, m.id),
      updateVariant(
        db,
        id,
        l.id,
        input({ Size: "L", Color: "Black" }, { isActive: false }),
      ),
    ]);
    expect(results.map((r) => r.ok).sort()).toEqual([false, true]);
    expect((await listVariants(db, id)).filter((v) => v.isActive)).toHaveLength(
      1,
    );
  });

  it.each(["draft", "archived"] as const)(
    "of a %s product can go",
    async (status) => {
      const id = await addProduct({ status });
      const variant = await addVariant(id);
      expect(
        await updateVariant(db, id, variant.id, input({}, { isActive: false })),
      ).toMatchObject({ ok: true });
      expect(await deleteVariant(db, id, variant.id)).toMatchObject({
        ok: true,
      });
      expect(await listVariants(db, id)).toEqual([]);
    },
  );
});

it("never touches a variant through another product", async () => {
  const id = await addProduct();
  const variant = await addVariant(id, {}, { stock: 5 });
  const other = await addProduct();

  const gone = {
    ok: false,
    formError: expect.stringContaining("no longer exists"),
  };
  expect(await updateVariant(db, other, variant.id, input({}))).toEqual(gone);
  expect(await adjustStock(db, other, variant.id, 1)).toEqual(gone);
  await deleteVariant(db, other, variant.id);
  expect(await listVariants(db, id)).toEqual([variant]);
});

it("reports a product that no longer exists", async () => {
  const id = crypto.randomUUID();
  const gone = {
    ok: false,
    formError: expect.stringContaining("no longer exists"),
  };
  expect(await setOptionNames(db, id, ["Size"])).toEqual(gone);
  expect(await createVariant(db, id, input({}))).toEqual(gone);
  expect(await updateVariant(db, id, id, input({}))).toEqual(gone);
  expect(await deleteVariant(db, id, id)).toEqual(gone);
});
