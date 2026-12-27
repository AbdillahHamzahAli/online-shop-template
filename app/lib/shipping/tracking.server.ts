import { z } from "zod";
import type { Config } from "~/lib/server/config.server";
import { logError } from "~/lib/server/log.server";
import { callRajaOngkir } from "./rajaongkir.server";

export type Parcel = {
  /** RajaOngkir courier code. */
  courier: string;
  trackingNumber: string;
  /** Phone number of the recipient. */
  phone: string;
};

export type Tracking =
  | {
      state: "found";
      delivered: boolean;
      /** As the courier words it, e.g. "ON PROCESS". */
      status: string;
      /** Newest first. */
      events: { time: string; description: string; place: string }[];
    }
  /** The courier does not know the number, or not yet. */
  | { state: "notFound" }
  | { state: "unavailable" };

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

const text = z
  .string()
  .nullish()
  .transform((value) => value?.trim() ?? "");
const waybill = z.object({
  delivered: z.boolean(),
  summary: z.object({ status: text }),
  manifest: z
    .array(
      z.object({
        manifest_description: text,
        manifest_date: text,
        manifest_time: text,
        city_name: text,
      }),
    )
    .nullish(),
});

/**
 * Where a parcel is. Never throws. The number of RajaOngkir calls is limited
 * and shared with checkout, so every answer is kept for a while, failures too.
 */
export async function trackParcel(
  { rajaOngkir, storeUrl }: Pick<Config, "rajaOngkir" | "storeUrl">,
  parcel: Parcel,
): Promise<Tracking> {
  if (!rajaOngkir) return { state: "unavailable" };
  const path = [parcel.courier, parcel.trackingNumber]
    .map(encodeURIComponent)
    .join("/");
  // Not a page: only the key of the cache entry.
  const key = `${storeUrl}/cache/tracking/${path}`;

  const cached = await readCache(key);
  if (cached) return cached;
  const tracking = await askCourier(rajaOngkir, parcel);
  await writeCache(key, tracking);
  return tracking;
}

async function askCourier(
  config: NonNullable<Config["rajaOngkir"]>,
  { courier, trackingNumber, phone }: Parcel,
): Promise<Tracking> {
  const result = await callRajaOngkir(
    config,
    {
      method: "POST",
      path: "track/waybill",
      query: {
        awb: trackingNumber,
        courier,
        // Required by some couriers, such as JNE.
        last_phone_number: phone.replace(/\D/g, "").slice(-5),
      },
    },
    waybill,
  );
  if (!result.ok) return { state: result.reason };

  const { delivered, summary, manifest } = result.data;
  const events = (manifest ?? [])
    .map((event) => ({
      sortKey: `${event.manifest_date} ${event.manifest_time}`,
      time: formatTime(event.manifest_date, event.manifest_time),
      description: event.manifest_description,
      place: event.city_name,
    }))
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
    .map(({ sortKey: _, ...event }) => event);
  return { state: "found", delivered, status: summary.status, events };
}

const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

/** Local time of the courier; the API does not say which time zone that is. */
function formatTime(date: string, time: string): string {
  const parsed = new Date(`${date}T${time || "00:00:00"}Z`);
  return Number.isNaN(parsed.getTime())
    ? `${date} ${time}`.trim()
    : dateTime.format(parsed);
}

function secondsToKeep(tracking: Tracking): number {
  if (tracking.state === "unavailable") return 5 * MINUTE;
  if (tracking.state === "found" && tracking.delivered) return 7 * DAY;
  return 30 * MINUTE;
}

/** The browser types know `caches`, but not the default cache of Workers. */
const edgeCache = () => (caches as unknown as { default: Cache }).default;

async function readCache(key: string): Promise<Tracking | undefined> {
  try {
    const response = await edgeCache().match(key);
    return response && ((await response.json()) as Tracking);
  } catch (error) {
    logError("Could not read the tracking cache", {}, error);
  }
}

async function writeCache(key: string, tracking: Tracking) {
  try {
    await edgeCache().put(
      key,
      Response.json(tracking, {
        headers: { "Cache-Control": `max-age=${secondsToKeep(tracking)}` },
      }),
    );
  } catch (error) {
    logError("Could not write the tracking cache", {}, error);
  }
}
