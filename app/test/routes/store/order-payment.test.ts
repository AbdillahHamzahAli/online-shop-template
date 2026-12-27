import { RouterContextProvider } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import {
  startPayment,
  type StartResult,
} from "~/lib/payments/start-payment.server";
import type { Config } from "~/lib/server/config.server";
import { configContext, dbContext } from "~/lib/server/context.server";
import { action } from "~/routes/store/order-payment";

vi.mock("~/lib/payments/start-payment.server");
const start = vi.mocked(startPayment);
beforeEach(() => {
  start.mockReset();
});

const orderId = crypto.randomUUID();
const keys = { clientId: "client", secretKey: "secret", baseUrl: "" };

function pay(result?: StartResult, doku: Config["doku"] = keys) {
  if (result) start.mockResolvedValue(result);
  const context = new RouterContextProvider();
  context.set(dbContext, {} as never);
  context.set(configContext, {
    storeUrl: "https://shop.test",
    cookieSecret: "",
    doku,
    rajaOngkir: null,
  });
  return action({
    params: { orderId },
    context,
  } as unknown as Parameters<typeof action>[0]);
}

async function locationOf(result: StartResult) {
  const response = await pay(result);
  return response instanceof Response && response.headers.get("location");
}

it("redirects to the payment page", async () => {
  const url = "https://doku.test/1";
  expect(await locationOf({ ok: true, url })).toBe(url);
});

it("goes back to an order that is not waiting for payment", async () => {
  expect(await locationOf({ ok: false, reason: "closed" })).toBe(
    `/orders/${orderId}`,
  );
});

it.each(["timeUp", "unavailable"] as const)("explains %s", async (reason) => {
  expect(await pay({ ok: false, reason })).toEqual({
    ok: false,
    formError: expect.any(String),
  });
});

it("answers 404 for an unknown order", async () => {
  await expect(pay({ ok: false, reason: "missing" })).rejects.toMatchObject({
    init: { status: 404 },
  });
});

it("explains that payment is closed without keys", async () => {
  expect(await pay(undefined, null)).toMatchObject({ ok: false });
  expect(start).not.toHaveBeenCalled();
});
