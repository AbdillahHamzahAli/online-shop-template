import { and, asc, eq, sql, sum } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import {
  cart,
  cartItem,
  product,
  productImage,
  productVariant,
} from "~/db/schema";
import type { Tx } from "~/lib/catalog/lock-product.server";
import type { ActionResult } from "~/lib/form";
import { formatNumber } from "~/lib/format";

/** Why a line cannot be ordered as it is. */
type LineProblem = "unavailable" | "soldOut" | "tooMany";

export type Cart = Awaited<ReturnType<typeof readCart>>;
export type CartLine = Cart["lines"][number];

/** The cart with current prices and stock. An unknown cart is empty. */
export async function readCart(db: Db, cartId: string | null) {
  const lines = cartId ? await findLines(db, cartId) : [];
  const sellable = lines.filter(
    ({ problem }) => problem !== "unavailable" && problem !== "soldOut",
  );
  const total = (value: (line: (typeof lines)[number]) => number) =>
    sellable.reduce((sum, line) => sum + value(line) * line.quantity, 0);
  return {
    lines,
    subtotal: total(({ price }) => price),
    weightGrams: total(({ weightGrams }) => weightGrams),
    /** Whether the cart can be ordered as it is. */
    isReady: lines.length > 0 && lines.every(({ problem }) => !problem),
  };
}

async function findLines(db: Db, cartId: string) {
  const rows = await db.query.cartItem.findMany({
    where: eq(cartItem.cartId, cartId),
    orderBy: [asc(cartItem.createdAt), asc(cartItem.variantId)],
    columns: { variantId: true, quantity: true, seenPrice: true },
    with: {
      variant: {
        columns: {
          sku: true,
          options: true,
          price: true,
          stock: true,
          weightGrams: true,
          isActive: true,
        },
        with: {
          product: {
            columns: { name: true, slug: true, status: true, optionNames: true },
            with: {
              images: {
                columns: { r2Key: true, alt: true, variantId: true },
                orderBy: [asc(productImage.position), asc(productImage.createdAt)],
              },
            },
          },
        },
      },
    },
  });
  return rows.map(({ variant, variantId, quantity, seenPrice }) => {
    const { product, isActive, options, ...values } = variant;
    const { images, optionNames, name, slug } = product;
    const isSold = isActive && product.status === "active";
    return {
      ...values,
      variantId,
      quantity,
      seenPrice,
      name,
      slug,
      optionValues: optionNames.map((option) => options[option]),
      image: images.find((image) => image.variantId === variantId) ?? images[0],
      problem: findProblem(isSold, values.stock, quantity),
    };
  });
}

function findProblem(
  isSold: boolean,
  stock: number,
  quantity: number,
): LineProblem | null {
  if (!isSold) return "unavailable";
  if (stock === 0) return "soldOut";
  return quantity > stock ? "tooMany" : null;
}

/** How many units are in the cart, for the header. */
export async function countCartUnits(db: Db, cartId: string | null) {
  if (!cartId) return 0;
  const [{ units }] = await db
    .select({ units: sum(cartItem.quantity).mapWith(Number) })
    .from(cartItem)
    .where(eq(cartItem.cartId, cartId));
  return units ?? 0;
}

/** Add units to the cart. It is created when the visitor has none yet. */
export function addToCart(
  db: Db,
  cartId: string | null,
  { variantId, quantity }: { variantId: string; quantity: number },
): Promise<{ ok: true; cartId: string } | { ok: false; formError: string }> {
  return db.transaction(async (tx) => {
    const hasCart = cartId !== null && (await lockCart(tx, cartId));
    const variant = await findSoldVariant(tx, variantId);
    if (!variant) return notSold;

    const inCart = hasCart ? await findQuantity(tx, cartId, variantId) : 0;
    if (inCart + quantity > variant.stock) {
      return refuse(
        inCart > 0
          ? `${describeStock(variant.stock)} You already have ${formatNumber(inCart)} in your cart.`
          : describeStock(variant.stock),
      );
    }
    const id = hasCart ? cartId : await createCart(tx);
    const values = { quantity: inCart + quantity, seenPrice: variant.price };
    await tx
      .insert(cartItem)
      .values({ cartId: id, variantId, ...values })
      .onConflictDoUpdate({
        target: [cartItem.cartId, cartItem.variantId],
        set: values,
      });
    return { ok: true, cartId: id };
  });
}

/** Set the quantity of an item that is in the cart. */
export function setQuantity(
  db: Db,
  cartId: string | null,
  { variantId, quantity }: { variantId: string; quantity: number },
): Promise<ActionResult> {
  return db.transaction(async (tx) => {
    if (!cartId || !(await lockCart(tx, cartId))) return notInCart;
    const variant = await findSoldVariant(tx, variantId);
    if (!variant) return notSold;
    if (quantity > variant.stock) return refuse(describeStock(variant.stock));
    const updated = await tx
      .update(cartItem)
      // The cart showed the current price next to the quantity.
      .set({ quantity, seenPrice: variant.price })
      .where(isItem(cartId, variantId))
      .returning({ quantity: cartItem.quantity });
    return updated.length > 0 ? { ok: true } : notInCart;
  });
}

/** Succeeds when the item is already gone. */
export async function removeFromCart(
  db: Db,
  cartId: string | null,
  variantId: string,
): Promise<ActionResult> {
  if (cartId) {
    await db.transaction(async (tx) => {
      await lockCart(tx, cartId);
      await tx.delete(cartItem).where(isItem(cartId, variantId));
    });
  }
  return { ok: true };
}

/**
 * Lock a cart until the transaction ends, and mark it as used. Every change
 * takes this lock first, and so does placing an order. False when it is gone.
 */
export async function lockCart(tx: Tx, cartId: string): Promise<boolean> {
  const locked = await tx
    .update(cart)
    .set({ updatedAt: new Date() })
    .where(eq(cart.id, cartId))
    .returning({ id: cart.id });
  return locked.length > 0;
}

async function createCart(tx: Tx): Promise<string> {
  const [created] = await tx.insert(cart).values({}).returning();
  return created.id;
}

/** Only active variants of active products can be bought. */
export const isSoldVariant = and(
  eq(productVariant.isActive, true),
  sql`exists (select from ${product} where ${product.id} = ${productVariant.productId} and ${product.status} = 'active')`,
);

async function findSoldVariant(tx: Tx, variantId: string) {
  const [variant] = await tx
    .select({ price: productVariant.price, stock: productVariant.stock })
    .from(productVariant)
    .where(and(eq(productVariant.id, variantId), isSoldVariant));
  return variant;
}

async function findQuantity(tx: Tx, cartId: string, variantId: string) {
  const [item] = await tx
    .select({ quantity: cartItem.quantity })
    .from(cartItem)
    .where(isItem(cartId, variantId));
  return item?.quantity ?? 0;
}

const isItem = (cartId: string, variantId: string) =>
  and(eq(cartItem.cartId, cartId), eq(cartItem.variantId, variantId));

const describeStock = (stock: number) =>
  stock === 0 ? "Sold out." : `Only ${formatNumber(stock)} left.`;

function refuse(formError: string): { ok: false; formError: string } {
  return { ok: false, formError };
}

const notSold = refuse("This product is no longer sold.");
const notInCart = refuse("This product is no longer in your cart.");
