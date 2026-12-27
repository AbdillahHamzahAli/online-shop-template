import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { callRajaOngkir } from "~/lib/shipping/rajaongkir.server";

const config = {
  apiKey: "test-key",
  baseUrl: "https://shipping.test/api/v1",
  originId: 1,
  couriers: "jne",
};
const fetchMock = vi.fn<typeof fetch>();
const call = () =>
  callRajaOngkir(
    config,
    { method: "POST", path: "calculate", form: { weight: "500" } },
    z.array(z.object({ cost: z.number() })),
  );

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

it("sends the key and the form, and returns the data", async () => {
  fetchMock.mockResolvedValue(Response.json({ meta: {}, data: [{ cost: 9 }] }));
  expect(await call()).toEqual({ ok: true, data: [{ cost: 9 }] });
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toBe("https://shipping.test/api/v1/calculate");
  expect(init).toMatchObject({ method: "POST", headers: { key: "test-key" } });
  expect(String(init?.body)).toBe("weight=500");
});

it("tells nothing found apart from a failure", async () => {
  const answer = (message: string, status: number) =>
    fetchMock.mockResolvedValueOnce(
      Response.json({ meta: { message }, data: null }, { status }),
    );
  answer("Calculate Domestic Shipping Cost not found", 400);
  expect(await call()).toEqual({ ok: false, reason: "notFound" });
  answer("Invalid Awb", 404);
  expect(await call()).toEqual({ ok: false, reason: "notFound" });
  answer("Invalid API key", 401);
  expect(await call()).toEqual({ ok: false, reason: "unavailable" });
  fetchMock.mockRejectedValueOnce(new Error("timeout"));
  expect(await call()).toEqual({ ok: false, reason: "unavailable" });
  fetchMock.mockResolvedValueOnce(Response.json({ data: "unexpected" }));
  expect(await call()).toEqual({ ok: false, reason: "unavailable" });
});
