import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { product, productVariant } from "~/db/schema";
import type { ActionResult } from "~/lib/form";
import { formatNumber } from "~/lib/format";
import { isUniqueViolation } from "~/lib/server/db-errors.server";
import { describeChanges, logEvent } from "~/lib/server/log.server";
import { onCommit, transact } from "~/lib/server/transaction.server";
import { lockProduct, type Tx } from "./lock-product.server";

/** Largest value of a PostgreSQL `integer`, the type of stock and weight. */
export const MAX_INTEGER = 2_147_483_647;

export type VariantInput = {
  /** The option names the form was built with, to detect an outdated form. */
  optionNames: string[];
  /** One value per option name, in the same order. */
  optionValues: string[];
  sku: string;
  price: number;
  compareAtPrice: number | null;
  weightGrams: number;
  isActive: boolean;
};

export type AdminVariant = Awaited<ReturnType<typeof listVariants>>[number];

export function listVariants(db: Db | Tx, productId: string) {
  return db
    .select({
      id: productVariant.id,
      sku: productVariant.sku,
      options: productVariant.options,
      price: productVariant.price,
      compareAtPrice: productVariant.compareAtPrice,
      stock: productVariant.stock,
      weightGrams: productVariant.weightGrams,
      isActive: productVariant.isActive,
    })
    .from(productVariant)
    .where(eq(productVariant.productId, productId))
    .orderBy(asc(productVariant.createdAt), asc(productVariant.id));
}

/** Option names are fixed once variants use them as keys. */
export function setOptionNames(
  db: Db,
  productId: string,
  optionNames: string[],
): Promise<ActionResult> {
  return transact(db, async (tx) => {
    if (!(await lockProduct(tx, productId))) return productGone;
    if (
      await tx.$count(productVariant, eq(productVariant.productId, productId))
    ) {
      return failure(
        "Options can only change while the product has no variants.",
      );
    }
    await tx
      .update(product)
      .set({ optionNames })
      .where(eq(product.id, productId));
    onCommit(tx, () =>
      logEvent("The options of a product changed", { productId, optionNames }),
    );
    return { ok: true, message: "Options saved" };
  });
}

export async function createVariant(
  db: Db,
  productId: string,
  input: VariantInput & { stock: number },
): Promise<ActionResult> {
  try {
    return await transact(db, async (tx) => {
      const locked = await lockProduct(tx, productId);
      if (!locked) return productGone;
      if (!isCurrentForm(input, locked.optionNames)) return optionsChanged;

      const siblings = await listVariants(tx, productId);
      await tx.insert(productVariant).values({
        ...columns(input),
        productId,
        options: buildOptions(input, siblings),
        stock: input.stock,
      });
      const { sku, price, stock } = input;
      onCommit(tx, () =>
        logEvent("A variant was created", { productId, sku, price, stock }),
      );
      return {
        ok: true,
        message: input.optionNames.length
          ? "Variant added"
          : "Price and stock saved",
      };
    });
  } catch (error) {
    return explainDuplicate(error, input);
  }
}

/** Does not change stock; see `adjustStock`. */
export async function updateVariant(
  db: Db,
  productId: string,
  variantId: string,
  input: VariantInput,
): Promise<ActionResult> {
  try {
    return await transact(db, async (tx) => {
      const locked = await lockProduct(tx, productId);
      if (!locked) return productGone;
      if (!isCurrentForm(input, locked.optionNames)) return optionsChanged;

      const variants = await listVariants(tx, productId);
      const current = variants.find((v) => v.id === variantId);
      if (!current) return variantGone;
      if (!input.isActive && isLastActive(current, variants, locked.status)) {
        return { ok: false, fieldErrors: { isActive: [lastActiveMessage] } };
      }

      const options = buildOptions(input, variants, current);
      await respellOptions(tx, productId, current.options, options);
      await tx
        .update(productVariant)
        .set({ ...columns(input), options })
        .where(isVariant(productId, variantId));
      onCommit(tx, () =>
        logEvent("A variant was changed", {
          productId,
          variantId,
          sku: input.sku,
          changes: describeChanges(current, { ...columns(input), options }),
        }),
      );
      return { ok: true, message: "Variant saved" };
    });
  } catch (error) {
    return explainDuplicate(error, input);
  }
}

/** Succeeds when the variant is already gone. */
export function deleteVariant(
  db: Db,
  productId: string,
  variantId: string,
): Promise<ActionResult> {
  return transact(db, async (tx) => {
    const locked = await lockProduct(tx, productId);
    if (!locked) return productGone;
    const variants = await listVariants(tx, productId);
    const current = variants.find((v) => v.id === variantId);
    if (current && isLastActive(current, variants, locked.status)) {
      return failure(lastActiveMessage);
    }
    await tx.delete(productVariant).where(isVariant(productId, variantId));
    if (current) {
      const { sku } = current;
      onCommit(tx, () =>
        logEvent("A variant was deleted", { productId, variantId, sku }),
      );
    }
    return { ok: true, message: "Variant deleted" };
  });
}

/**
 * Add `delta` to the stock, or remove it when negative. One relative UPDATE,
 * because checkout decreases the same column at the same time.
 */
export async function adjustStock(
  db: Db,
  productId: string,
  variantId: string,
  delta: number,
): Promise<ActionResult> {
  const quantity = formatNumber(Math.abs(delta));
  const [updated] = await db
    .update(productVariant)
    .set({ stock: sql`${productVariant.stock} + ${delta}` })
    .where(
      and(
        isVariant(productId, variantId),
        // Compared this way around, the sum cannot overflow.
        delta < 0
          ? gte(productVariant.stock, -delta)
          : lte(productVariant.stock, MAX_INTEGER - delta),
      ),
    )
    .returning({ sku: productVariant.sku, stock: productVariant.stock });
  if (updated) {
    logEvent("The stock of a variant changed", {
      productId,
      variantId,
      delta,
      ...updated,
    });
    return {
      ok: true,
      message: `${delta < 0 ? "Removed" : "Added"} ${quantity}. Stock is now ${formatNumber(updated.stock)}.`,
    };
  }

  const [current] = await db
    .select({ stock: productVariant.stock })
    .from(productVariant)
    .where(isVariant(productId, variantId));
  if (!current) return variantGone;
  const left = formatNumber(current.stock);
  return {
    ok: false,
    fieldErrors: {
      quantity: [
        delta < 0
          ? `Cannot remove ${quantity}. Stock left: ${left}.`
          : `Cannot add ${quantity}. Stock is ${left} and the maximum is ${formatNumber(MAX_INTEGER)}.`,
      ],
    },
  };
}

function isVariant(productId: string, variantId: string) {
  return and(
    eq(productVariant.id, variantId),
    eq(productVariant.productId, productId),
  );
}

function columns(input: VariantInput) {
  const { sku, price, compareAtPrice, weightGrams, isActive } = input;
  return { sku, price, compareAtPrice, weightGrams, isActive };
}

function isCurrentForm(input: VariantInput, optionNames: string[]) {
  return (
    input.optionValues.length === optionNames.length &&
    input.optionNames.length === optionNames.length &&
    optionNames.every((name, i) => name === input.optionNames[i])
  );
}

function isLastActive(
  variant: AdminVariant,
  variants: AdminVariant[],
  status: string,
) {
  return (
    status === "active" &&
    variant.isActive &&
    !variants.some((v) => v.isActive && v.id !== variant.id)
  );
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * "black" becomes "Black" when another variant already spells it that way, so
 * the unique constraint, which is case-sensitive, also catches these duplicates
 * and shoppers never see both. The spelling a variant already has can be
 * corrected; `respellOptions` then applies it to the other variants.
 */
function buildOptions(
  input: VariantInput,
  variants: AdminVariant[],
  current?: AdminVariant,
): Record<string, string> {
  return Object.fromEntries(
    input.optionNames.map((name, i) => {
      const value = input.optionValues[i];
      if (current && sameText(current.options[name], value))
        return [name, value];
      const match = variants.find((v) => sameText(v.options[name], value));
      return [name, match?.options[name] ?? value];
    }),
  );
}

async function respellOptions(
  tx: Tx,
  productId: string,
  from: Record<string, string>,
  to: Record<string, string>,
) {
  for (const [name, value] of Object.entries(to)) {
    if (from[name] === value || !sameText(from[name], value)) continue;
    await tx
      .update(productVariant)
      .set({
        options: sql`jsonb_set(${productVariant.options}, array[${name}]::text[], to_jsonb(${value}::text))`,
      })
      .where(
        and(
          eq(productVariant.productId, productId),
          sql`${productVariant.options} ->> ${name}::text = ${from[name]}`,
        ),
      );
  }
}

function explainDuplicate(error: unknown, input: VariantInput): ActionResult {
  if (isUniqueViolation(error, "product_variant_sku_unique")) {
    return {
      ok: false,
      fieldErrors: { sku: ["Another variant already uses this SKU."] },
    };
  }
  if (isUniqueViolation(error, "product_variant_options_unique")) {
    return input.optionNames.length === 0
      ? failure(
          "This product already has its price and stock. Edit those instead.",
        )
      : {
          ok: false,
          fieldErrors: {
            optionValues: ["Another variant already has these options."],
          },
        };
  }
  throw error;
}

function failure(formError: string): ActionResult {
  return { ok: false, formError };
}

const productGone = failure("This product no longer exists.");
const variantGone = failure(
  "This variant no longer exists. Someone may have deleted it.",
);
const optionsChanged = failure(
  "The options of this product have changed. Close this form and try again.",
);
const lastActiveMessage =
  "An active product needs at least one active variant. Activate another variant, or set the product to draft first.";
