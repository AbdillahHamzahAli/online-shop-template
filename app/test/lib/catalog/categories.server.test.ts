import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { category, product } from "~/db/schema";
import {
  categoryForm,
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from "~/lib/catalog/categories.server";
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

async function addCategory(name: string, slug: string) {
  const [row] = await db.insert(category).values({ name, slug }).returning();
  return row;
}

function parse(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    formData.set(name, value);
  }
  return parseForm(categoryForm, formData);
}

describe("categoryForm", () => {
  it("trims the name and slug", () => {
    expect(parse({ name: " Shirts ", slug: " shirts-2 " })).toEqual({
      ok: true,
      data: { name: "Shirts", slug: "shirts-2" },
    });
  });

  it("asks for a slug when it is empty", () => {
    expect(parse({ name: "Shirts", slug: "" })).toMatchObject({
      ok: false,
      fieldErrors: { slug: ["Enter a slug."] },
    });
  });

  it.each(["Shirts", "a b", "-a", "a-", "a--b", "a/b", "baju-é"])(
    "refuses the slug %j",
    (slug) => {
      const result = parse({ name: "Shirts", slug });
      expect(result).toMatchObject({
        ok: false,
        fieldErrors: { slug: [expect.any(String)] },
      });
    },
  );
});

it("lists categories by name with their product counts", async () => {
  await addCategory("Shirts", "shirts");
  const hats = await addCategory("Hats", "hats");
  await db.insert(product).values([
    { name: "Cap", slug: "cap", categoryId: hats.id },
    { name: "Beanie", slug: "beanie", categoryId: hats.id, status: "archived" },
    { name: "Mug", slug: "mug" },
  ]);

  expect(await listCategories(db)).toMatchObject([
    { name: "Hats", slug: "hats", productCount: 2 },
    { name: "Shirts", slug: "shirts", productCount: 0 },
  ]);
});

it("returns a slug error when creating or renaming into a taken slug", async () => {
  const input = { name: "Hats", slug: "hats" };
  expect(await createCategory(db, input)).toMatchObject({ ok: true });
  expect(await createCategory(db, input)).toMatchObject({
    ok: false,
    fieldErrors: { slug: [expect.any(String)] },
  });

  const shirts = await addCategory("Shirts", "shirts");
  expect(await updateCategory(db, shirts.id, input)).toMatchObject({
    ok: false,
    fieldErrors: { slug: [expect.any(String)] },
  });
  expect(await listCategories(db)).toMatchObject([
    { name: "Hats" },
    { name: "Shirts" },
  ]);
});

it("renames a category", async () => {
  const { id } = await addCategory("Hats", "hats");
  const input = { name: "Caps", slug: "hats" };
  expect(await updateCategory(db, id, input)).toMatchObject({ ok: true });
  expect(await listCategories(db)).toMatchObject([input]);
});

it("reports a category that no longer exists on rename", async () => {
  const input = { name: "Caps", slug: "caps" };
  expect(await updateCategory(db, crypto.randomUUID(), input)).toMatchObject({
    ok: false,
    formError: expect.any(String),
  });
});

it("keeps the products of a deleted category", async () => {
  const { id } = await addCategory("Hats", "hats");
  await db
    .insert(product)
    .values({ name: "Cap", slug: "cap", categoryId: id });

  expect(await deleteCategory(db, id)).toMatchObject({ ok: true });
  expect(await listCategories(db)).toEqual([]);
  expect(
    await db.query.product.findFirst({ where: eq(product.slug, "cap") }),
  ).toMatchObject({ name: "Cap", categoryId: null });
});
