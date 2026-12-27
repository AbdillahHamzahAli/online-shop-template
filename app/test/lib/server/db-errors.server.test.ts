import { expect, it } from "vitest";
import { category, product } from "~/db/schema";
import { isUniqueViolation } from "~/lib/server/db-errors.server";
import { createTestDb } from "~/test/db.server";

it("recognizes only the named unique constraint", async () => {
  const db = await createTestDb();
  await db.insert(category).values({ name: "Shirts", slug: "shirts" });
  const duplicate = await db
    .insert(category)
    .values({ name: "Other", slug: "shirts" })
    .catch((error: unknown) => error);

  expect(isUniqueViolation(duplicate, "category_slug_unique")).toBe(true);
  expect(isUniqueViolation(duplicate, "product_slug_unique")).toBe(false);

  const missingCategory = await db
    .insert(product)
    .values({ name: "A", slug: "a", categoryId: crypto.randomUUID() })
    .catch((error: unknown) => error);
  expect(missingCategory).toBeInstanceOf(Error);
  expect(isUniqueViolation(missingCategory, "product_slug_unique")).toBe(false);
});
