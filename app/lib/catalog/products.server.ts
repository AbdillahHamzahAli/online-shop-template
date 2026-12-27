import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  or,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import type { Db } from "~/db/client.server";
import {
  category,
  product,
  productImage,
  productStatus,
  productVariant,
} from "~/db/schema";
import type { ActionResult } from "~/lib/form";
import { isUniqueViolation } from "~/lib/server/db-errors.server";
import { logError, logEvent } from "~/lib/server/log.server";
import { onCommit, transact } from "~/lib/server/transaction.server";
import { nameAndSlug } from "./categories.server";
import { contains } from "./contains.server";
import { lockProduct } from "./lock-product.server";

const PAGE_SIZE = 20;

const status = z.enum(productStatus.enumValues);

/** Reads the URL of the product list. Anything invalid counts as not set. */
export const productFilters = z.object({
  q: z.string().trim().catch(""),
  status: status.optional().catch(undefined),
  /** A category ID, or "none" for products without a category. */
  category: z.union([z.literal("none"), z.guid()]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
});

export type ProductFilters = z.output<typeof productFilters>;

export const productForm = z.object({
  ...nameAndSlug,
  description: z.string().trim(),
  categoryId: z.union([z.literal("").transform(() => null), z.guid()]),
});
export type ProductInput = z.output<typeof productForm>;

export const statusForm = z.object({ status });
export type ProductStatus = z.output<typeof status>;

const productGone: ActionResult = {
  ok: false,
  formError: "This product no longer exists.",
};

/**
 * One page of products, newest first. A page past the end gives the last page.
 * Prices and stock only cover active variants, the ones that can be sold.
 */
export async function listProducts(db: Db, filters: ProductFilters) {
  const where = matches(db, filters);
  const total = await db.$count(product, where);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filters.page, pageCount);

  const rows = await db.query.product.findMany({
    columns: { id: true, name: true, status: true },
    with: {
      category: { columns: { name: true } },
      variants: {
        columns: { price: true, stock: true },
        where: eq(productVariant.isActive, true),
      },
      images: {
        columns: { r2Key: true },
        orderBy: [asc(productImage.position), asc(productImage.createdAt)],
        limit: 1,
      },
    },
    where,
    orderBy: [desc(product.createdAt), desc(product.id)],
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const products = rows.map(({ variants, images, category, ...row }) => {
    const prices = variants.map((variant) => variant.price);
    return {
      ...row,
      categoryName: category?.name,
      imageKey: images[0]?.r2Key,
      /** Null when nothing can be sold: there is no active variant. */
      offer:
        variants.length === 0
          ? null
          : {
              minPrice: Math.min(...prices),
              maxPrice: Math.max(...prices),
              stock: variants.reduce((sum, { stock }) => sum + stock, 0),
            },
    };
  });
  return { products, total, page, pageCount };
}

export type ProductListItem = Awaited<
  ReturnType<typeof listProducts>
>["products"][number];

function matches(db: Db, filters: ProductFilters): SQL | undefined {
  const conditions: (SQL | undefined)[] = [];
  if (filters.q) {
    const withSku = db
      .select({ id: productVariant.productId })
      .from(productVariant)
      .where(contains(productVariant.sku, filters.q));
    conditions.push(
      or(contains(product.name, filters.q), inArray(product.id, withSku)),
    );
  }
  if (filters.status) conditions.push(eq(product.status, filters.status));
  if (filters.category) {
    conditions.push(
      filters.category === "none"
        ? isNull(product.categoryId)
        : eq(product.categoryId, filters.category),
    );
  }
  return and(...conditions);
}

/** New products are drafts without variants. */
export async function createProduct(
  db: Db,
  input: ProductInput,
): Promise<{ ok: true; productId: string } | (ActionResult & { ok: false })> {
  try {
    const [created] = await db
      .insert(product)
      .values(input)
      .returning({ id: product.id });
    logEvent("A product was created", productFields(created.id, input));
    return { ok: true, productId: created.id };
  } catch (error) {
    return describeWriteError(db, input, error);
  }
}

export async function updateProduct(
  db: Db,
  productId: string,
  input: ProductInput,
): Promise<ActionResult> {
  try {
    const updated = await db
      .update(product)
      .set(input)
      .where(eq(product.id, productId))
      .returning({ id: product.id });
    if (updated.length === 0) return productGone;
    logEvent("A product was changed", productFields(productId, input));
  } catch (error) {
    return describeWriteError(db, input, error);
  }
  return { ok: true, message: "Product saved" };
}

/** Without the description, which can be long. */
function productFields(productId: string, input: ProductInput) {
  const { name, slug, categoryId } = input;
  return { productId, name, slug, categoryId };
}

/** Rethrows any error that the admin cannot fix in the form. */
async function describeWriteError(
  db: Db,
  { categoryId }: ProductInput,
  error: unknown,
): Promise<ActionResult & { ok: false }> {
  if (isUniqueViolation(error, "product_slug_unique")) {
    return {
      ok: false,
      fieldErrors: { slug: ["Another product already uses this slug."] },
    };
  }
  // The category was deleted after the form was opened.
  if (
    categoryId &&
    (await db.$count(category, eq(category.id, categoryId))) === 0
  ) {
    return {
      ok: false,
      fieldErrors: { categoryId: ["This category no longer exists."] },
    };
  }
  throw error;
}

export function setProductStatus(
  db: Db,
  productId: string,
  status: ProductStatus,
): Promise<ActionResult> {
  return transact(db, async (tx) => {
    const current = await lockProduct(tx, productId);
    if (!current) return productGone;
    if (status === "active") {
      const activeVariants = await tx.$count(
        productVariant,
        and(
          eq(productVariant.productId, productId),
          eq(productVariant.isActive, true),
        ),
      );
      if (activeVariants === 0) {
        return {
          ok: false,
          formError: "Add at least one active variant first.",
        };
      }
    }
    await tx.update(product).set({ status }).where(eq(product.id, productId));
    onCommit(tx, () =>
      logEvent("The status of a product changed", {
        productId,
        from: current.status,
        to: status,
      }),
    );
    return { ok: true, message: statusMessages[status] };
  });
}

const statusMessages: Record<ProductStatus, string> = {
  draft: "Product moved to drafts",
  active: "Product activated",
  archived: "Product archived",
};

/** Only drafts can be deleted. Also removes the image files from R2. */
export async function deleteProduct(
  db: Db,
  bucket: Pick<R2Bucket, "delete">,
  productId: string,
): Promise<ActionResult> {
  const imageKeys = await transact(db, async (tx) => {
    const row = await lockProduct(tx, productId);
    if (!row) return [];
    if (row.status !== "draft") return null;
    const images = await tx
      .select({ r2Key: productImage.r2Key })
      .from(productImage)
      .where(eq(productImage.productId, productId));
    await tx.delete(product).where(eq(product.id, productId));
    onCommit(tx, () => logEvent("A product was deleted", { productId }));
    return images.map((image) => image.r2Key);
  });
  if (!imageKeys) {
    return {
      ok: false,
      formError: "Only drafts can be deleted. Archive this product instead.",
    };
  }

  if (imageKeys.length > 0) {
    try {
      await bucket.delete(imageKeys);
    } catch (error) {
      // The product is gone; leftover files are only wasted storage.
      logError(
        "Could not delete the images of a product from R2",
        { r2Keys: imageKeys },
        error,
      );
    }
  }
  return { ok: true, message: "Product deleted" };
}
