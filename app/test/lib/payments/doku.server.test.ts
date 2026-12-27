import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkPayment, createCheckoutPage } from "~/lib/payments/doku.server";

const config = {
  clientId: "client",
  secretKey: "secret",
  baseUrl: "https://doku.test",
};
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

describe("createCheckoutPage", () => {
  const create = () => createCheckoutPage(config, "request-1", { order: {} });
  const page = {
    message: ["SUCCESS"],
    response: {
      payment: { url: "https://doku.test/p/1", expired_date: "20261228000500" },
    },
  };

  it.each([200, 409])("returns the page of a %i answer", async (status) => {
    fetchMock.mockResolvedValue(Response.json(page, { status }));
    expect(await create()).toEqual({
      url: "https://doku.test/p/1",
      expiresAt: new Date("2026-12-27T17:05:00Z"),
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://doku.test/checkout/v1/payment");
    expect(init).toMatchObject({
      method: "POST",
      headers: {
        "Client-Id": "client",
        "Request-Id": "request-1",
        "Request-Timestamp": expect.stringMatching(/T\d\d:\d\d:\d\dZ$/),
        Signature: expect.stringMatching(/^HMACSHA256=/),
      },
    });
  });

  it("returns nothing for refusals, failures, and strange answers", async () => {
    for (const response of [
      Response.json({ error_messages: ["no"] }, { status: 400 }),
      Response.json({ message: ["REQUEST ID ALREADY USED"] }, { status: 400 }),
      Response.json({ error_messages: ["busy"] }, { status: 409 }),
      Response.json({ response: { payment: { url: "javascript:alert(1)" } } }),
      new Response("<html>"),
    ]) {
      fetchMock.mockResolvedValueOnce(response);
      expect(await create()).toBeNull();
    }
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect(await create()).toBeNull();
  });
});

describe("checkPayment", () => {
  const check = () => checkPayment(config, "INV1");
  const answer = (status: string, invoice = "INV1") =>
    Response.json({
      order: { invoice_number: invoice, amount: "20000.00" },
      transaction: { status },
      channel: { id: "QRIS" },
    });

  it("reports a payment", async () => {
    fetchMock.mockResolvedValue(answer("SUCCESS"));
    expect(await check()).toEqual({
      status: "paid",
      amount: 20000,
      channel: "QRIS",
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://doku.test/orders/v1/status/INV1",
    );
  });

  it("knows when nothing was paid", async () => {
    for (const response of [
      answer("PENDING"),
      answer("FAILED"),
      answer("EXPIRED"),
      Response.json(
        {
          error: {
            code: "data_not_found",
            type: "not_found",
            message: "Invoice Number or Req ID not found",
          },
        },
        { status: 404 },
      ),
    ]) {
      fetchMock.mockResolvedValueOnce(response);
      expect(await check()).toEqual({ status: "unpaid" });
    }
  });

  it("concludes nothing from an unusable answer", async () => {
    for (const response of [
      new Response("not found", { status: 502 }),
      new Response("<h1>404 Not Found</h1>", { status: 404 }),
      new Response(null, { status: 404 }),
      Response.json({ message: "no Route matched" }, { status: 404 }),
      Response.json({ error_messages: ["signature"] }, { status: 401 }),
      Response.json({}),
      answer("SUCCESS", "INV2"),
    ]) {
      fetchMock.mockResolvedValueOnce(response);
      expect(await check()).toEqual({ status: "unknown" });
    }
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect(await check()).toEqual({ status: "unknown" });
  });
});
