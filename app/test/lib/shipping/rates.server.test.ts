import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findRates, searchDestinations } from "~/lib/shipping/rates.server";

const config = {
  apiKey: "test-key",
  baseUrl: "https://shipping.test/api/v1",
  originId: 7,
  couriers: "jne:jnt",
};
const fetchMock = vi.fn<typeof fetch>();
const answer = (data: unknown) =>
  fetchMock.mockImplementation(async () => Response.json({ data }));
const parcel = { destinationId: 2, weightGrams: 1500 };

/** The part of the Workers cache that is used here. */
function createCache() {
  const kept = new Map<string, Response>();
  return {
    match: async (key: URL) => kept.get(String(key))?.clone(),
    put: async (key: URL, response: Response) => {
      kept.set(String(key), response);
    },
  };
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  const cache = createCache();
  vi.stubGlobal("caches", { open: async () => cache });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

const rate = {
  name: "Jalur Nugraha Ekakurir (JNE)",
  code: "jne",
  service: "REG",
  description: "Layanan Reguler",
  cost: 20_000,
  etd: "2 day",
};

describe("findRates", () => {
  it("asks for the parcel from the store and returns the services", async () => {
    answer([rate]);
    expect(await findRates(config, parcel)).toEqual({
      ok: true,
      data: [
        {
          courier: "jne",
          courierName: rate.name,
          service: "REG",
          description: "Layanan Reguler",
          cost: 20_000,
          days: "2",
        },
      ],
    });
    expect(String(fetchMock.mock.calls[0][1]?.body)).toBe(
      "origin=7&destination=2&weight=1500&courier=jne%3Ajnt",
    );
  });

  it.each([
    ["2-3 day", "2-3"],
    ["3 HARI", "3"],
    ["0 day", "0"],
    ["", null],
    ["6 hour", null],
    [null, null],
  ])("reads the time on the way %j as %j", async (etd, days) => {
    answer([{ ...rate, etd }]);
    expect(await findRates(config, parcel)).toMatchObject({ data: [{ days }] });
  });

  it("offers only services for parcels, cheapest first", async () => {
    const services: [string, string, number][] = [
      ["jne", "SPS", 403_000],
      ["jne", "JTR", 45_000],
      ["jne", "JTR<130", 450_000],
      ["jne", "JTR>130", 750_000],
      ["jne", "JTR>200", 800_000],
      ["sicepat", "HALU", 10_500],
      ["jne", "REG", 12_000],
    ];
    answer(
      services.map(([code, service, cost]) => ({ ...rate, code, service, cost })),
    );
    const found = await findRates(config, parcel);
    expect(found.ok && found.data.map(({ service }) => service)).toEqual([
      "HALU",
      "REG",
      "JTR",
    ]);
  });

  it("asks once per parcel", async () => {
    answer([rate]);
    const first = await findRates(config, parcel);
    expect(await findRates(config, parcel)).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await findRates(config, { ...parcel, weightGrams: 1501 });
    await findRates(config, { ...parcel, destinationId: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("asks again after a failure", async () => {
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect(await findRates(config, parcel)).toMatchObject({ ok: false });
    answer([rate]);
    expect(await findRates(config, parcel)).toMatchObject({ ok: true });
  });

  it("works without a cache", async () => {
    vi.stubGlobal("caches", undefined);
    answer([rate]);
    expect(await findRates(config, parcel)).toMatchObject({ ok: true });
  });
});

it("asks once for the same place in another spelling", async () => {
  answer([
    {
      id: 2,
      label: "KEMANG, MAMPANG PRAPATAN, JAKARTA SELATAN, DKI JAKARTA, 12730",
      province_name: "DKI JAKARTA",
      city_name: "JAKARTA SELATAN",
      district_name: "MAMPANG PRAPATAN",
      subdistrict_name: "KEMANG",
      zip_code: "12730",
    },
  ]);
  const found = await searchDestinations(config, "Kemang  Mampang");
  expect(found).toMatchObject({
    data: [{ id: 2, subdistrict: "KEMANG", postalCode: "12730" }],
  });
  expect(await searchDestinations(config, " kemang mampang ")).toEqual(found);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
