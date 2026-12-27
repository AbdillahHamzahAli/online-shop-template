import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./workers/app.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "toko-online",
    entrypoint,
    compatibilityDate: "2026-12-17",
    observability: {
      enabled: true,
      // Searches and form values do not belong in logs and traces.
      redactQueryString: true,
      logs: { enabled: true },
      traces: { enabled: true, headSamplingRate: 0.05 },
      issues: { enabled: true },
    },
    env: {
      // Create it with caching disabled so stock and prices are never stale (see README).
      HYPERDRIVE: bindings.hyperdrive({ id: "fb77e52ab1cb43e4864b019a2a47a76d" }),
      PRODUCT_IMAGES: bindings.r2({
        name: "tokoonline",
        // With a token in .env, development uses the real bucket. Without one,
        // images go to a local simulation in .cloudflare/state.
        dev: { remote: Boolean(process.env.CLOUDFLARE_API_TOKEN) },
      }),
      JOBS: bindings.queue({ name: "toko-online-jobs" }),
      // Anyone can report browser errors, so each address gets a few a minute.
      BROWSER_ERROR_LIMIT: bindings.rateLimit({
        namespace: "1001",
        simple: { limit: 20, period: 60 },
      }),
      BETTER_AUTH_SECRET: bindings.secret(),
      BETTER_AUTH_URL: bindings.secret(),

      // Payments. Without the keys, shoppers cannot pay.
      DOKU_CLIENT_ID: bindings.secret(),
      DOKU_SECRET_KEY: bindings.secret(),
      DOKU_BASE_URL: bindings.text(
        process.env.DOKU_BASE_URL || "https://api-sandbox.doku.com",
      ),

      // Shipping costs and tracking. Without the key, checkout is closed.
      RAJAONGKIR_API_KEY: bindings.secret(),
      RAJAONGKIR_BASE_URL: bindings.text(
        process.env.RAJAONGKIR_BASE_URL ||
          "https://rajaongkir.komerce.id/api/v1",
      ),
      // The subdistrict that parcels are sent from. Not a secret, and here so that
      // a deploy without .env does not close the checkout.
      RAJAONGKIR_ORIGIN_ID: bindings.text(
        process.env.RAJAONGKIR_ORIGIN_ID || "17601",
      ),
      RAJAONGKIR_COURIERS: bindings.text(
        process.env.RAJAONGKIR_COURIERS || "jne:jnt:sicepat",
      ),
    },
    // Expires unpaid orders.
    triggers: [triggers.scheduled({ schedule: "*/10 * * * *" })],
  },
});
