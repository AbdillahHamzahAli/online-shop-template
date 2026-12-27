import { z } from "zod";
import type { RajaOngkirConfig } from "~/lib/server/config.server";
import { logError } from "~/lib/server/log.server";

const TIMEOUT_MS = 10_000;
const envelope = z.object({ data: z.unknown() });

type RajaOngkirRequest = {
  method: "GET" | "POST";
  /** Path below the base URL, e.g. "destination/domestic-destination". */
  path: string;
  query?: Record<string, string>;
  form?: Record<string, string>;
};

export type RajaOngkirResult<T> =
  | { ok: true; data: T }
  /** `notFound`: the service answered that there is nothing to return. */
  | { ok: false; reason: "notFound" | "unavailable" };

/** Every call to RajaOngkir. Docs: https://rajaongkir.com/docs/shipping-cost */
export async function callRajaOngkir<S extends z.ZodType>(
  config: RajaOngkirConfig,
  { method, path, query, form }: RajaOngkirRequest,
  dataSchema: S,
): Promise<RajaOngkirResult<z.output<S>>> {
  const url = new URL(`${config.baseUrl}/${path}`);
  url.search = new URLSearchParams(query).toString();
  try {
    const response = await fetch(url, {
      method,
      headers: { key: config.apiKey },
      body: form && new URLSearchParams(form),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) {
      const { data } = envelope.parse(await response.json());
      return { ok: true, data: dataSchema.parse(data) };
    }
    const message = await response.text();
    // Shipping costs answer 400 with "not found", and an unknown tracking number
    // 404 with "Invalid Awb".
    if (
      response.status === 404 ||
      (response.status === 400 && /not found/i.test(message))
    ) {
      return { ok: false, reason: "notFound" };
    }
    logError("RajaOngkir refused a request", {
      path,
      status: response.status,
      answer: message.slice(0, 500),
    });
  } catch (error) {
    logError("RajaOngkir gave no usable answer", { path }, error);
  }
  return { ok: false, reason: "unavailable" };
}
