import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import {
  cartItem,
  order,
  orderItem,
  product,
  productVariant,
} from "~/db/schema";
import { isSoldVariant, lockCart, readCart } from "~/lib/cart/cart.server";
import type { Tx } from "~/lib/catalog/lock-product.server";
import { formatRupiah } from "~/lib/format";
import { moveOrder } from "~/lib/orders/move-order.server";
import type { RajaOngkirConfig } from "~/lib/server/config.server";
import { logEvent } from "~/lib/server/log.server";
import { onCommit, transact } from "~/lib/server/transaction.server";
import {
  type Destination,
  findRates,
  type Rate,
  searchDestinations,
} from "~/lib/shipping/rates.server";
import { applyVoucher } from "~/lib/vouchers/apply-voucher.server";
import type { PlaceOrderInput } from "./checkout-form.server";
import { createOrderNumber } from "./order-number";

/** How long an order keeps its stock without being paid. */
const HOLD_MS = 24 * 60 * 60 * 1000;

export type PlaceOrderResult =
  | { ok: true; orderId: string }
  | {
      ok: false;
      formError?: string;
      fieldErrors?: Record<string, string[]>;
      /** The voucher with its discount now, when the total has changed. */
      voucher?: { code: string; discount: number } | null;
    };

type Refusal = Extract<PlaceOrderResult, { ok: false }>;

/** Rolls the transaction back, so nothing is taken or created. */
class OrderRefused extends Error {
  constructor(readonly refusal: Refusal) {
    super("The order was refused");
  }
}

/**
 * Turn a cart into an order. Nothing in `input` is trusted for prices: they,
 * the discount, and the shipping cost are looked up again. Calling it again
 * with the same `orderId` returns the order that exists.
 */
export async function placeOrder(
  db: Db,
  config: RajaOngkirConfig,
  cartId: string | null,
  input: PlaceOrderInput,
): Promise<PlaceOrderResult> {
  if (await orderExists(db, input.orderId)) {
    return { ok: true, orderId: input.orderId };
  }
  const { isReady, weightGrams } = await readCart(db, cartId);
  if (!cartId || !isReady) return cartChanged;

  // Outside the transaction, so that a slow answer does not hold any locks.
  const shipping = await findShipping(config, input, weightGrams);
  if (!shipping.ok) return shipping;

  try {
    return await transact(db, (tx) =>
      createOrder(tx, cartId, input, { ...shipping, weightGrams }),
    );
  } catch (error) {
    if (error instanceof OrderRefused) return error.refusal;
    // The original error is dropped on purpose: Drizzle puts the query
    // parameters in its message, the address and the email included.
    const cause = error instanceof Error ? error.cause : undefined;
    const code = cause instanceof Error && "code" in cause ? cause.code : "none";
    throw new Error(`Could not create the order. PostgreSQL error: ${code}`);
  }
}

type Shipping = { destination: Destination; rate: Rate };

async function findShipping(
  config: RajaOngkirConfig,
  input: PlaceOrderInput,
  weightGrams: number,
): Promise<({ ok: true } & Shipping) | Refusal> {
  const { destinationId } = input;
  const [places, rates] = await Promise.all([
    searchDestinations(config, input.destinationSearch),
    findRates(config, { destinationId, weightGrams }),
  ]);
  const isDown = [places, rates].some(
    (result) => !result.ok && result.reason === "unavailable",
  );
  if (isDown) {
    return {
      ok: false,
      formError:
        "Shipping costs cannot be calculated right now. Try again in a few moments.",
    };
  }
  const destination =
    places.ok && places.data.find(({ id }) => id === destinationId);
  if (!destination) {
    return fieldError("destinationId", "Search for the subdistrict and choose it again.");
  }
  const rate =
    rates.ok &&
    rates.data.find(
      ({ courier, service }) =>
        courier === input.rate.courier && service === input.rate.service,
    );
  if (!rate) {
    return fieldError("rate", "This shipping option is no longer available. Choose another one.");
  }
  return { ok: true, destination, rate };
}

async function createOrder(
  tx: Tx,
  cartId: string,
  input: PlaceOrderInput,
  { destination, rate, weightGrams }: Shipping & { weightGrams: number },
): Promise<PlaceOrderResult> {
  const { orderId, email } = input;
  // A second click waits here, and then finds the order of the first.
  await lockCart(tx, cartId);
  if (await orderExists(tx, orderId)) return { ok: true, orderId };

  const items = await takeStock(tx, cartId);
  const weight = items.reduce((sum, i) => sum + i.weightGrams * i.quantity, 0);
  if (items.length === 0 || weight !== weightGrams) {
    throw new OrderRefused(cartChanged);
  }
  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const voucher = await useVoucher(tx, input.voucherCode, { subtotal, email });
  const discount = voucher?.discount ?? 0;
  const total = subtotal - discount + rate.cost;
  if (total !== input.expectedTotal) {
    throw new OrderRefused({
      ok: false,
      formError: `The total changed to ${formatRupiah(total)}. Check the details, then place the order again.`,
      voucher: voucher && { code: voucher.code, discount },
    });
  }

  const now = new Date();
  const orderNumber = createOrderNumber(now);
  const { id: destinationId, label: _, ...place } = destination;
  await tx.insert(order).values({
    id: orderId,
    orderNumber,
    customerEmail: email,
    recipientName: input.recipientName,
    phone: input.phone,
    street: input.street,
    ...place,
    destinationId,
    subtotal,
    voucherId: voucher?.voucherId,
    voucherCode: voucher?.code,
    discount,
    shippingCost: rate.cost,
    total,
    courier: rate.courier,
    courierService: rate.service,
    weightGrams,
    note: input.note,
    expiresAt: new Date(now.getTime() + HOLD_MS),
  });
  await tx
    .insert(orderItem)
    .values(items.map(({ weightGrams: _, ...item }) => ({ ...item, orderId })));
  await tx.delete(cartItem).where(eq(cartItem.cartId, cartId));
  onCommit(tx, () =>
    logEvent("An order was placed", {
      orderNumber,
      total,
      discount,
      voucherCode: voucher?.code,
      units: items.reduce((sum, { quantity }) => sum + quantity, 0),
      courier: rate.courier,
    }),
  );
  // There is nothing to pay, so no payment would ever confirm it.
  if (total === 0) await moveOrder(tx, orderId, "paid");
  return { ok: true, orderId };
}

/**
 * Take every item of the cart from the stock. The rows stay locked, so the
 * prices returned here are still right when the order is saved.
 */
async function takeStock(tx: Tx, cartId: string) {
  const wanted = await tx
    .select({ variantId: cartItem.variantId, quantity: cartItem.quantity })
    .from(cartItem)
    .where(eq(cartItem.cartId, cartId))
    // The same order as everywhere else, which prevents deadlocks.
    .orderBy(asc(cartItem.variantId));
  const taken = [];
  for (const { variantId, quantity } of wanted) {
    const [variant] = await tx
      .update(productVariant)
      .set({ stock: sql`${productVariant.stock} - ${quantity}` })
      .where(
        and(
          eq(productVariant.id, variantId),
          gte(productVariant.stock, quantity),
          isSoldVariant,
        ),
      )
      .returning({
        productId: productVariant.productId,
        sku: productVariant.sku,
        options: productVariant.options,
        unitPrice: productVariant.price,
        weightGrams: productVariant.weightGrams,
      });
    if (!variant) throw new OrderRefused(cartChanged);
    taken.push({ ...variant, variantId, quantity });
  }
  const names = await findProductNames(
    tx,
    taken.map(({ productId }) => productId),
  );
  return taken.map(({ productId, ...item }) => ({
    ...item,
    productName: names.get(productId)!,
  }));
}

async function findProductNames(tx: Tx, productIds: string[]) {
  const rows = await tx
    .select({ id: product.id, name: product.name })
    .from(product)
    .where(inArray(product.id, productIds));
  return new Map(rows.map(({ id, name }) => [id, name]));
}

async function useVoucher(
  tx: Tx,
  code: string | null,
  order: { subtotal: number; email: string },
) {
  if (!code) return null;
  const result = await applyVoucher(tx, { code, ...order });
  if (!result.ok) {
    throw new OrderRefused(fieldError("voucherCode", result.message));
  }
  return result;
}

async function orderExists(db: Db | Tx, orderId: string): Promise<boolean> {
  return (await db.$count(order, eq(order.id, orderId))) > 0;
}

function fieldError(field: string, message: string): Refusal {
  return { ok: false, fieldErrors: { [field]: [message] } };
}

const cartChanged: Refusal = {
  ok: false,
  formError: "Your cart has changed. Check it, then try again.",
};
