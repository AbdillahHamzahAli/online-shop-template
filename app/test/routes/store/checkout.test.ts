import { RouterContextProvider } from "react-router";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { findOrder } from "~/lib/orders/queries.server";
import type { Config } from "~/lib/server/config.server";
import { configContext, dbContext } from "~/lib/server/context.server";
import { action as cartAction } from "~/routes/store/cart";
import { action, loader } from "~/routes/store/checkout";
import { createTestDb } from "~/test/db.server";
import { createTestVariant } from "~/test/orders.server";

const open: Config = {
  storeUrl: "http://shop.test",
  cookieSecret: "secret",
  doku: null,
  rajaOngkir: {
    apiKey: "test-key",
    baseUrl: "https://shipping.test/api/v1",
    originId: 1,
    couriers: "jne",
  },
};
const closed: Config = { ...open, rajaOngkir: null };
let db: Db;

beforeAll(async () => {
  db = await createTestDb();
  vi.stubGlobal("fetch", async (url: URL) =>
    Response.json({
      data: url.pathname.endsWith("domestic-cost")
        ? [{ name: "JNE", code: "jne", service: "REG", cost: 20_000 }]
        : [
            {
              id: 2,
              label: "KEMANG",
              province_name: "DKI JAKARTA",
              city_name: "JAKARTA SELATAN",
              district_name: "MAMPANG PRAPATAN",
              subdistrict_name: "KEMANG",
              zip_code: "12730",
            },
          ],
    }),
  );
});
afterAll(() => vi.unstubAllGlobals());

/** The arguments of a loader or action of any store route. */
function visit(config: Config, cookie = "", form?: Record<string, string>) {
  const context = new RouterContextProvider();
  context.set(dbContext, db);
  context.set(configContext, config);
  const request = new Request("http://shop.test/", {
    method: form ? "POST" : "GET",
    headers: { cookie },
    body: form && new URLSearchParams(form),
  });
  return { request, context, params: {} } as never;
}

/** Puts one unit in a new cart and returns its cookie. */
async function fillCart() {
  const { id: variantId } = await createTestVariant(db);
  const form = { intent: "add", variantId, quantity: "1" };
  const added = await cartAction(visit(open, "", form));
  const headers = new Headers(added.init?.headers);
  return headers.get("Set-Cookie")!.split(";")[0];
}

/** What a loader or action throws, such as a redirect. */
const thrown = (promise: Promise<unknown>) =>
  promise.then(
    () => expect.unreachable(),
    (response: Response) => response.headers.get("Location"),
  );

it("is closed without a shipping service", async () => {
  const cookie = await fillCart();
  expect(await loader(visit(closed, cookie))).toEqual({ isOpen: false });
  const form = { intent: "check-voucher", voucherCode: "SAVE" };
  expect(await action(visit(closed, cookie, form))).toEqual({
    ok: false,
    formError: "Checkout is closed.",
  });
});

it("sends shoppers without anything to order to the cart", async () => {
  expect(await thrown(loader(visit(open)))).toBe("/cart");
});

it("orders the cart in the cookie and goes to the order", async () => {
  const cookie = await fillCart();
  const page = await loader(visit(open, cookie));
  if (!page.isOpen) return expect.unreachable();
  const form = {
    intent: "place-order",
    orderId: page.orderId,
    email: "Buyer@example.test",
    recipientName: "Budi",
    phone: "081234567890",
    street: "Jl. Contoh No. 1",
    destinationId: "2",
    destinationSearch: "kemang",
    rate: "jne:REG",
    expectedTotal: "120000",
  };
  const place = () => thrown(action(visit(open, cookie, form)));
  expect(await place()).toBe(`/orders/${page.orderId}`);
  // Sent again, e.g. because the first answer got lost.
  expect(await place()).toBe(`/orders/${page.orderId}`);
  expect(await findOrder(db, page.orderId)).toMatchObject({
    customerEmail: "buyer@example.test",
    total: 120_000,
  });
});
