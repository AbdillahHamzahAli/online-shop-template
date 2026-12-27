import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { trackParcel } from "~/lib/shipping/tracking.server";

const config = {
  storeUrl: "https://store.test",
  rajaOngkir: {
    apiKey: "test-key",
    baseUrl: "https://shipping.test/api/v1",
    originId: 1,
    couriers: "jne",
  },
};
const parcel = {
  courier: "jne",
  trackingNumber: "JNE123",
  phone: "+62 812-3456-7890",
};
const fetchMock = vi.fn<typeof fetch>();
const cache = new Map<string, Response>();
const put = vi.fn(async (key: string, response: Response) => {
  cache.set(key, response);
});
const match = vi.fn(async (key: string) => cache.get(key)?.clone());

beforeEach(() => {
  cache.clear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("caches", { default: { put, match } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

const event = (date: string, time: string, description: string) => ({
  manifest_code: "1",
  manifest_description: description,
  manifest_date: date,
  manifest_time: time,
  city_name: "BANDUNG",
});

function answerWith(data: unknown) {
  fetchMock.mockResolvedValueOnce(Response.json({ meta: {}, data }));
}

const onItsWay = {
  delivered: false,
  summary: { status: "ON PROCESS" },
  manifest: [
    event("2026-12-26", "08:00:00", "Received"),
    event("2026-12-27", "09:30:00", "Departed"),
  ],
};

const keptFor = () => put.mock.lastCall?.[1].headers.get("Cache-Control");

it("asks for the parcel and returns its events, newest first", async () => {
  answerWith(onItsWay);
  expect(await trackParcel(config, parcel)).toEqual({
    state: "found",
    delivered: false,
    status: "ON PROCESS",
    events: [
      { time: "27 Dec 2026, 09:30", description: "Departed", place: "BANDUNG" },
      { time: "26 Dec 2026, 08:00", description: "Received", place: "BANDUNG" },
    ],
  });
  const [url, init] = fetchMock.mock.calls[0];
  expect(init?.method).toBe("POST");
  expect(Object.fromEntries(new URL(String(url)).searchParams)).toEqual({
    awb: "JNE123",
    courier: "jne",
    last_phone_number: "67890",
  });
});

it("asks once and then answers from the cache", async () => {
  answerWith(onItsWay);
  const first = await trackParcel(config, parcel);
  expect(await trackParcel(config, parcel)).toEqual(first);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(keptFor()).toBe("max-age=1800");
});

it("keeps a delivered parcel for days", async () => {
  answerWith({ ...onItsWay, delivered: true, manifest: null });
  expect(await trackParcel(config, parcel)).toMatchObject({
    delivered: true,
    events: [],
  });
  expect(keptFor()).toBe("max-age=604800");
});

it("shows a date it cannot read as it is", async () => {
  answerWith({ ...onItsWay, manifest: [event("kemarin", "", "Received")] });
  expect(await trackParcel(config, parcel)).toMatchObject({
    events: [{ time: "kemarin" }],
  });
});

it("keeps failures for a while too", async () => {
  fetchMock.mockResolvedValueOnce(
    Response.json({ meta: { message: "AWB not found" } }, { status: 404 }),
  );
  expect(await trackParcel(config, parcel)).toEqual({ state: "notFound" });
  expect(keptFor()).toBe("max-age=1800");

  cache.clear();
  fetchMock.mockRejectedValueOnce(new Error("timeout"));
  const unavailable = { state: "unavailable" };
  expect(await trackParcel(config, parcel)).toEqual(unavailable);
  expect(await trackParcel(config, parcel)).toEqual(unavailable);
  expect(keptFor()).toBe("max-age=300");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("still answers when the cache fails", async () => {
  match.mockRejectedValueOnce(new Error("no cache"));
  put.mockRejectedValueOnce(new Error("no cache"));
  answerWith(onItsWay);
  expect(await trackParcel(config, parcel)).toMatchObject({ state: "found" });
});

it("is unavailable without a key", async () => {
  expect(await trackParcel({ ...config, rajaOngkir: null }, parcel)).toEqual({
    state: "unavailable",
  });
  expect(fetchMock).not.toHaveBeenCalled();
});
