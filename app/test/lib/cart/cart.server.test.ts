import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { cartItem, product, productVariant } from "~/db/schema";
import { readCartId, serializeCartId } from "~/lib/cart/cart-cookie.server";
import {
  addToCart,
  countCartUnits,
  readCart,
  removeFromCart,
  setQuantity,
} from "~/lib/cart/cart.server";
import type { Config } from "~/lib/server/config.server";
import { createTestDb } from "~/test/db.server";
import { createTestVariant } from "~/test/orders.server";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});

async function fillCart(quantity: number, stock = 10) {
  const variant = await createTestVariant(db, { stock });
  const added = await addToCart(db, null, { variantId: variant.id, quantity });
  if (!added.ok) throw new Error(added.formError);
  return { cartId: added.cartId, variantId: variant.id, variant };
}

const refused = (message: string) => ({ ok: false, formError: message });

describe("addToCart", () => {
  it("creates a cart, then adds to it", async () => {
    const { cartId, variantId } = await fillCart(2);
    const other = await createTestVariant(db, { price: 5000, weightGrams: 100 });
    expect(await addToCart(db, cartId, { variantId, quantity: 1 })).toEqual({
      ok: true,
      cartId,
    });
    await addToCart(db, cartId, { variantId: other.id, quantity: 1 });
    expect(await readCart(db, cartId)).toMatchObject({
      lines: [
        { variantId, quantity: 3, problem: null },
        { variantId: other.id, quantity: 1, problem: null },
      ],
      subtotal: 305_000,
      weightGrams: 1600,
      isReady: true,
    });
    expect(await countCartUnits(db, cartId)).toBe(4);
  });

  it("starts a new cart when the old one is gone", async () => {
    const { id: variantId } = await createTestVariant(db);
    const gone = crypto.randomUUID();
    const added = await addToCart(db, gone, { variantId, quantity: 1 });
    expect(added).toEqual({ ok: true, cartId: expect.any(String) });
    expect(added).not.toMatchObject({ cartId: gone });
  });

  it("keeps to the stock, counting what is in the cart", async () => {
    const { cartId, variantId } = await fillCart(2, 3);
    expect(await addToCart(db, cartId, { variantId, quantity: 2 })).toEqual(
      refused("Only 3 left. You already have 2 in your cart."),
    );
    expect(await addToCart(db, null, { variantId, quantity: 4 })).toEqual(
      refused("Only 3 left."),
    );
    expect(await countCartUnits(db, cartId)).toBe(2);
  });

  it("refuses what is not sold", async () => {
    const hidden = await createTestVariant(db, { isActive: false });
    const draft = await createTestVariant(db);
    await db
      .update(product)
      .set({ status: "draft" })
      .where(eq(product.id, draft.productId));
    for (const variantId of [hidden.id, draft.id, crypto.randomUUID()]) {
      expect(await addToCart(db, null, { variantId, quantity: 1 })).toEqual(
        refused("This product is no longer sold."),
      );
    }
  });
});

describe("changing a cart", () => {
  it("sets a quantity up to the stock", async () => {
    const { cartId, variantId } = await fillCart(1, 3);
    const set = (quantity: number) =>
      setQuantity(db, cartId, { variantId, quantity });
    expect(await set(3)).toEqual({ ok: true });
    expect(await set(4)).toEqual(refused("Only 3 left."));
    expect(await countCartUnits(db, cartId)).toBe(3);
  });

  it("removes an item, also when it is already gone", async () => {
    const { cartId, variantId } = await fillCart(1);
    expect(await removeFromCart(db, cartId, variantId)).toEqual({ ok: true });
    expect(await removeFromCart(db, cartId, variantId)).toEqual({ ok: true });
    expect(await readCart(db, cartId)).toMatchObject({
      lines: [],
      isReady: false,
    });
    expect(
      await setQuantity(db, cartId, { variantId, quantity: 1 }),
    ).toMatchObject({ ok: false });
  });

  it("never touches another cart", async () => {
    const mine = await fillCart(1);
    const theirs = await fillCart(1);
    await removeFromCart(db, mine.cartId, theirs.variantId);
    await setQuantity(db, mine.cartId, {
      variantId: theirs.variantId,
      quantity: 5,
    });
    expect(await countCartUnits(db, theirs.cartId)).toBe(1);
  });
});

describe("what changed since the shopper looked", () => {
  it.each([
    ["tooMany", { stock: 1 }, 200_000],
    ["soldOut", { stock: 0 }, 0],
    ["unavailable", { isActive: false }, 0],
  ] as const)("is reported as %s", async (problem, change, subtotal) => {
    const { cartId, variantId } = await fillCart(2);
    await db
      .update(productVariant)
      .set(change)
      .where(eq(productVariant.id, variantId));
    expect(await readCart(db, cartId)).toMatchObject({
      lines: [{ problem }],
      subtotal,
      isReady: false,
    });
  });

  it("includes the price, until the quantity is changed", async () => {
    const { cartId, variantId } = await fillCart(2);
    await db
      .update(productVariant)
      .set({ price: 120_000 })
      .where(eq(productVariant.id, variantId));
    expect(await readCart(db, cartId)).toMatchObject({
      lines: [{ price: 120_000, seenPrice: 100_000 }],
      subtotal: 240_000,
      isReady: true,
    });
    await setQuantity(db, cartId, { variantId, quantity: 1 });
    const [item] = await db
      .select()
      .from(cartItem)
      .where(eq(cartItem.variantId, variantId));
    expect(item.seenPrice).toBe(120_000);
  });
});

describe("the cart cookie", () => {
  const config: Config = {
    storeUrl: "https://shop.test",
    cookieSecret: "secret",
    doku: null,
    rajaOngkir: null,
  };
  const read = (cookie: string, secret = "secret") =>
    readCartId(new Request("https://shop.test", { headers: { cookie } }), {
      ...config,
      cookieSecret: secret,
    });

  it("returns the ID only with a valid signature", async () => {
    const id = crypto.randomUUID();
    const header = await serializeCartId(id, config);
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/Secure/);
    expect(header).toMatch(/SameSite=Lax/);
    const cookie = header.split(";")[0];
    expect(await read(cookie)).toBe(id);
    expect(await read(cookie, "another secret")).toBeNull();
    expect(await read(`cart=${btoa(JSON.stringify(id))}`)).toBeNull();
    expect(await read("")).toBeNull();
  });
});
