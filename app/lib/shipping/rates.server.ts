import { z } from "zod";
import type { RajaOngkirConfig } from "~/lib/server/config.server";
import { callRajaOngkir, type RajaOngkirResult } from "./rajaongkir.server";

const HOUR = 60 * 60;
const MAX_DESTINATIONS = 20;

type RajaOngkirRequest = Parameters<typeof callRajaOngkir>[1];

const destinations = z.array(
  z
    .object({
      id: z.number().int(),
      label: z.string(),
      province_name: z.string(),
      city_name: z.string(),
      district_name: z.string(),
      subdistrict_name: z.string(),
      zip_code: z.coerce.string(),
    })
    .transform((place) => ({
      id: place.id,
      label: place.label,
      subdistrict: place.subdistrict_name,
      district: place.district_name,
      city: place.city_name,
      province: place.province_name,
      postalCode: place.zip_code,
    })),
);
export type Destination = z.output<typeof destinations>[number];

/** "2 day", "2-3 day", or "3 HARI", but not "6 hour". */
const DAYS = /^\s*(\d+(?:\s*-\s*\d+)?)\s*(?:days?|hari)?\s*$/i;

const rates = z.array(
  z
    .object({
      name: z.string(),
      code: z.string(),
      service: z.string(),
      description: z.string().nullish(),
      cost: z.number().int().min(0),
      etd: z.string().nullish(),
    })
    .transform(({ name, code, service, description, cost, etd }) => ({
      courier: code,
      courierName: name,
      service,
      description: description ?? "",
      cost,
      /** Days on the way, e.g. "2" or "2-3", "0" for the same day; null when not known. */
      days: etd?.match(DAYS)?.[1] ?? null,
    })),
);
export type Rate = z.output<typeof rates>[number];

/** Subdistricts whose name, district, city, or postal code matches. */
export function searchDestinations(
  config: RajaOngkirConfig,
  search: string,
): Promise<RajaOngkirResult<Destination[]>> {
  const request = {
    method: "GET",
    path: "destination/domestic-destination",
    query: {
      search: search.trim().replace(/\s+/g, " ").toLowerCase(),
      limit: String(MAX_DESTINATIONS),
      offset: "0",
    },
  } as const;
  return callCached(config, request, destinations, 7 * 24 * HOUR);
}

/**
 * JNE also returns services that are no choice for a parcel: they cost hundreds
 * of thousands of rupiah for a single kilogram.
 */
const isForParcels = ({ courier, service }: Rate) =>
  courier !== "jne" || !/^(SPS$|JTR[<>])/.test(service);

/** What a parcel from the store to a subdistrict costs, cheapest first. */
export async function findRates(
  config: RajaOngkirConfig,
  { destinationId, weightGrams }: { destinationId: number; weightGrams: number },
): Promise<RajaOngkirResult<Rate[]>> {
  const request = {
    method: "POST",
    path: "calculate/domestic-cost",
    form: {
      origin: String(config.originId),
      destination: String(destinationId),
      weight: String(weightGrams),
      courier: config.couriers,
    },
  } as const;
  const found = await callCached(config, request, rates, HOUR);
  if (!found.ok) return found;
  const data = found.data
    .filter(isForParcels)
    .sort((a, b) => a.cost - b.cost);
  return { ok: true, data };
}

/**
 * The daily quota is small, and checkout asks the same question again when the
 * order is placed. So answers are kept in the cache of the data center. Workers
 * without a custom domain have no such cache and call RajaOngkir every time.
 */
async function callCached<S extends z.ZodType>(
  config: RajaOngkirConfig,
  request: RajaOngkirRequest,
  dataSchema: S,
  maxAgeSeconds: number,
): Promise<RajaOngkirResult<z.output<S>>> {
  // Vitest runs on Node, which has no `caches`.
  const cache = await globalThis.caches?.open("rajaongkir");
  const key = new URL(`${config.baseUrl}/${request.path}`);
  key.search = new URLSearchParams({ ...request.query, ...request.form }).toString();

  const kept = await cache?.match(key);
  if (kept) return kept.json();

  const result = await callRajaOngkir(config, request, dataSchema);
  if (result.ok || result.reason === "notFound") {
    await cache?.put(
      key,
      Response.json(result, {
        headers: { "Cache-Control": `max-age=${maxAgeSeconds}` },
      }),
    );
  }
  return result;
}
