import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { order, productVariant, voucher } from "~/db/schema";
import { addToCart, countCartUnits, readCart } from "~/lib/cart/cart.server";
import type { PlaceOrderInput } from "~/lib/checkout/checkout-form.server";
import { placeOrder } from "~/lib/checkout/place-order.server";
import { findOrder } from "~/lib/orders/queries.server";
import { createTestDb } from "~/test/db.server";
import { createTestVariant } from "~/test/orders.server";

const config = {
  apiKey: "test-key",
  baseUrl: "https://shipping.test/api/v1",
  originId: 1,
  couriers: "jne",
};
const place = {
  id: 2,
  label: "KEMANG, MAMPANG PRAPATAN, JAKARTA SELATAN, DKI JAKARTA, 12730",
  province_name: "DKI JAKARTA",
  city_name: "JAKARTA SELATAN",
  district_name: "MAMPANG PRAPATAN",
  subdistrict_name: "KEMANG",
  zip_code: "12730",
};
let db: Db;
let shippingCost: number;
let count = 0;

beforeAll(async () => {
  db = await createTestDb();
  vi.stubGlobal("fetch", async (url: URL) =>
    Response.json({
      data: url.pathname.endsWith("domestic-cost")
        ? [{ name: "JNE", code: "jne", service: "REG", cost: shippingCost, etd: "" }]
        : [place],
    }),
  );
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  shippingCost = 20_000;
});

/** Two units of a new variant of Rp 100.000, and the form that orders them. */
async function fillCart(variant: { stock?: number; price?: number } = {}) {
  const { id: variantId } = await createTestVariant(db, variant);
  const added = await addToCart(db, null, { variantId, quantity: 2 });
  if (!added.ok) throw new Error(added.formError);
  return { variantId, cartId: added.cartId, input: createInput() };
}

function createInput(values: Partial<PlaceOrderInput> = {}): PlaceOrderInput {
  return {
    orderId: crypto.randomUUID(),
    email: "buyer@example.test",
    recipientName: "Budi",
    phone: "081234567890",
    street: "Jl. Contoh No. 1",
    destinationId: 2,
    destinationSearch: "kemang",
    rate: { courier: "jne", service: "REG" },
    voucherCode: null,
    note: null,
    expectedTotal: 220_000,
    ...values,
  };
}

async function addVoucher(values: Partial<typeof voucher.$inferInsert> = {}) {
  const [row] = await db
    .insert(voucher)
    .values({ code: `ORDER${++count}`, type: "fixed", value: 50_000, ...values })
    .returning();
  return row;
}

async function stockOf(variantId: string) {
  const [row] = await db
    .select({ stock: productVariant.stock })
    .from(productVariant)
    .where(eq(productVariant.id, variantId));
  return row.stock;
}

async function usesOf(voucherId: string) {
  const [row] = await db
    .select({ usedCount: voucher.usedCount })
    .from(voucher)
    .where(eq(voucher.id, voucherId));
  return row.usedCount;
}

/** Nothing was created, taken, or used. */
async function expectNothingHappened(
  orderId: string,
  cartId: string,
  variantId: string,
  stock = 10,
) {
  expect(await findOrder(db, orderId)).toBeUndefined();
  expect(await stockOf(variantId)).toBe(stock);
  expect(await countCartUnits(db, cartId)).toBe(2);
}

describe("placeOrder", () => {
  it("creates the order, takes the stock, and empties the cart", async () => {
    const { cartId, variantId, input } = await fillCart();
    const { id: voucherId, code } = await addVoucher();
    const placed = { ...input, voucherCode: code, expectedTotal: 170_000 };
    expect(await placeOrder(db, config, cartId, placed)).toEqual({
      ok: true,
      orderId: input.orderId,
    });
    const created = await findOrder(db, input.orderId);
    expect(created).toMatchObject({
      orderNumber: expect.stringMatching(/^TO\d{6}[2-9A-Z]{7}$/),
      status: "pending_payment",
      customerEmail: "buyer@example.test",
      subdistrict: "KEMANG",
      city: "JAKARTA SELATAN",
      postalCode: "12730",
      destinationId: 2,
      subtotal: 200_000,
      voucherId,
      voucherCode: code,
      discount: 50_000,
      shippingCost: 20_000,
      total: 170_000,
      courier: "jne",
      courierService: "REG",
      weightGrams: 1000,
      items: [{ variantId, unitPrice: 100_000, quantity: 2 }],
    });
    const hours = (created!.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeCloseTo(24, 1);
    expect(await stockOf(variantId)).toBe(8);
    expect(await usesOf(voucherId)).toBe(1);
    expect((await readCart(db, cartId)).lines).toEqual([]);
  });

  it("creates one order for a double click", async () => {
    const { cartId, variantId, input } = await fillCart();
    const place = () => placeOrder(db, config, cartId, input);
    const placed = { ok: true, orderId: input.orderId };
    expect(await Promise.all([place(), place()])).toEqual([placed, placed]);
    expect(await place()).toEqual(placed);
    expect(await stockOf(variantId)).toBe(8);
  });

  it("orders a cart only once, also from two tabs", async () => {
    const { cartId, variantId, input } = await fillCart();
    const results = await Promise.all([
      placeOrder(db, config, cartId, input),
      placeOrder(db, config, cartId, createInput()),
    ]);
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await stockOf(variantId)).toBe(8);
  });

  it("sells the last units to one of two shoppers", async () => {
    const first = await fillCart({ stock: 3 });
    const { variantId } = first;
    const second = await addToCart(db, null, { variantId, quantity: 2 });
    if (!second.ok) throw new Error(second.formError);
    const results = await Promise.all([
      placeOrder(db, config, first.cartId, first.input),
      placeOrder(db, config, second.cartId, createInput()),
    ]);
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await stockOf(variantId)).toBe(1);
  });

  it("gives the last use of a voucher to one of two shoppers", async () => {
    const { id, code } = await addVoucher({ usageLimit: 1 });
    const [first, second] = [await fillCart(), await fillCart()];
    const order = ({ cartId, input }: typeof first, email: string) =>
      placeOrder(db, config, cartId, {
        ...input,
        email,
        voucherCode: code,
        expectedTotal: 170_000,
      });
    const results = await Promise.all([
      order(first, "one@example.test"),
      order(second, "two@example.test"),
    ]);
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(results.find(({ ok }) => !ok)).toEqual({
      ok: false,
      fieldErrors: { voucherCode: ["This voucher has been used up."] },
    });
    expect(await usesOf(id)).toBe(1);
    const stocks = [
      await stockOf(first.variantId),
      await stockOf(second.variantId),
    ];
    expect(stocks.sort()).toEqual([10, 8]);
  });

  it("keeps the address out of the error when saving fails", async () => {
    const { cartId, variantId, input } = await fillCart();
    // PostgreSQL refuses this character in text.
    const broken = { ...input, street: "Jl. Rahasia\0" };
    await expect(placeOrder(db, config, cartId, broken)).rejects.toThrow(
      /^Could not create the order\. PostgreSQL error: \w{5}$/,
    );
    await expectNothingHappened(input.orderId, cartId, variantId);
  });

  it("marks an order without anything to pay as paid", async () => {
    shippingCost = 0;
    const { code } = await addVoucher({ type: "percentage", value: 100 });
    const { cartId, input } = await fillCart();
    await placeOrder(db, config, cartId, {
      ...input,
      voucherCode: code,
      expectedTotal: 0,
    });
    expect(await findOrder(db, input.orderId)).toMatchObject({
      status: "paid",
      total: 0,
      paidAt: expect.any(Date),
    });
  });
});

describe("when something changed since the shopper looked", () => {
  it.each(["price", "shipping cost"])("asks again for a new %s", async (what) => {
    const { cartId, variantId, input } = await fillCart();
    if (what === "shipping cost") shippingCost = 25_000;
    else {
      await db
        .update(productVariant)
        .set({ price: 102_500 })
        .where(eq(productVariant.id, variantId));
    }
    const result = await placeOrder(db, config, cartId, input);
    expect(result).toMatchObject({
      ok: false,
      formError: expect.stringMatching(/changed to Rp\s225\.000/),
      voucher: null,
    });
    await expectNothingHappened(input.orderId, cartId, variantId);

    const agreed = { ...input, expectedTotal: 225_000 };
    expect(await placeOrder(db, config, cartId, agreed)).toMatchObject({
      ok: true,
    });
  });

  it("does not count a voucher when the total differs", async () => {
    const { id, code } = await addVoucher();
    const { cartId, variantId, input } = await fillCart();
    const wrong = { ...input, voucherCode: code };
    expect(await placeOrder(db, config, cartId, wrong)).toMatchObject({
      formError: expect.stringMatching(/changed to Rp\s170\.000/),
      voucher: { code, discount: 50_000 },
    });
    expect(await usesOf(id)).toBe(0);
    await expectNothingHappened(input.orderId, cartId, variantId);
  });

  it("refuses a cart that cannot be ordered", async () => {
    const { cartId, variantId, input } = await fillCart();
    await db
      .update(productVariant)
      .set({ stock: 1 })
      .where(eq(productVariant.id, variantId));
    expect(await placeOrder(db, config, cartId, input)).toMatchObject({
      formError: expect.stringMatching(/Your cart has changed/),
    });
    await expectNothingHappened(input.orderId, cartId, variantId, 1);
    expect(await placeOrder(db, config, null, input)).toMatchObject({
      ok: false,
    });
  });

  it("gives back the stock it took when a later item is gone", async () => {
    const { cartId, variantId, input } = await fillCart();
    const other = await createTestVariant(db, { stock: 1 });
    await addToCart(db, cartId, { variantId: other.id, quantity: 1 });
    // Between reading the cart and creating the order, while the courier
    // answers, someone else buys the other product.
    const answer = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: URL) => {
      await db
        .update(productVariant)
        .set({ stock: 0 })
        .where(eq(productVariant.id, other.id));
      return answer(url);
    });
    const result = await placeOrder(db, config, cartId, input);
    vi.stubGlobal("fetch", answer);
    expect(result).toMatchObject({ ok: false });
    expect(await stockOf(variantId)).toBe(10);
    expect(await db.$count(order, eq(order.id, input.orderId))).toBe(0);
  });

  it.each([
    ["destinationId", { destinationId: 3 }],
    ["rate", { rate: { courier: "jne", service: "YES" } }],
    ["voucherCode", { voucherCode: "NOPE" }],
  ])("refuses an unknown %s", async (field, values) => {
    const { cartId, variantId, input } = await fillCart();
    expect(
      await placeOrder(db, config, cartId, { ...input, ...values }),
    ).toEqual({ ok: false, fieldErrors: { [field]: [expect.any(String)] } });
    await expectNothingHappened(input.orderId, cartId, variantId);
  });
});
