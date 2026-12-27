import { asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "~/db/client.server";
import { category, product } from "~/db/schema";
import type { ActionResult } from "~/lib/form";
import { isUniqueViolation } from "~/lib/server/db-errors.server";
import { logEvent } from "~/lib/server/log.server";

const maxLength = "Use at most 200 characters.";

/** Form fields shared by categories and products. */
export const nameAndSlug = {
  name: z.string().trim().min(1, "Enter a name.").max(200, maxLength),
  slug: z
    .string()
    .trim()
    .min(1, "Enter a slug.")
    .max(200, maxLength)
    .regex(
      /^([a-z0-9]+(-[a-z0-9]+)*)?$/,
      "Use lowercase letters and digits, separated by single hyphens.",
    ),
};

export const categoryForm = z.object(nameAndSlug);
export type CategoryInput = z.output<typeof categoryForm>;

export function listCategories(db: Db) {
  return db
    .select({
      id: category.id,
      name: category.name,
      slug: category.slug,
      productCount: count(product.id),
    })
    .from(category)
    .leftJoin(product, eq(product.categoryId, category.id))
    .groupBy(category.id)
    .orderBy(asc(category.name), asc(category.id));
}

export type CategoryListItem = Awaited<
  ReturnType<typeof listCategories>
>[number];

export async function createCategory(
  db: Db,
  input: CategoryInput,
): Promise<ActionResult> {
  try {
    const [{ id }] = await db
      .insert(category)
      .values(input)
      .returning({ id: category.id });
    logEvent("A category was created", { categoryId: id, ...input });
  } catch (error) {
    return slugTaken(error);
  }
  return { ok: true, message: "Category created" };
}

export async function updateCategory(
  db: Db,
  categoryId: string,
  input: CategoryInput,
): Promise<ActionResult> {
  try {
    const updated = await db
      .update(category)
      .set(input)
      .where(eq(category.id, categoryId))
      .returning({ id: category.id });
    if (updated.length === 0) {
      return { ok: false, formError: "This category no longer exists." };
    }
    logEvent("A category was changed", { categoryId, ...input });
  } catch (error) {
    return slugTaken(error);
  }
  return { ok: true, message: "Category saved" };
}

/** Products of the category stay, without a category. */
export async function deleteCategory(
  db: Db,
  categoryId: string,
): Promise<ActionResult> {
  const [deleted] = await db
    .delete(category)
    .where(eq(category.id, categoryId))
    .returning({ name: category.name });
  if (deleted) logEvent("A category was deleted", { categoryId, ...deleted });
  return { ok: true, message: "Category deleted" };
}

/** Rethrows any error other than a duplicate slug. */
function slugTaken(error: unknown): ActionResult {
  if (!isUniqueViolation(error, "category_slug_unique")) throw error;
  return {
    ok: false,
    fieldErrors: { slug: ["Another category already uses this slug."] },
  };
}
