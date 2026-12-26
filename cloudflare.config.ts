import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./workers/app.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "toko-online",
    entrypoint,
    compatibilityDate: "2026-12-17",
    observability: {
      enabled: true,
      logs: { enabled: true },
      traces: { enabled: true, headSamplingRate: 0.05 },
      issues: { enabled: true },
    },
    env: {
      // Create it with caching disabled so stock and prices are never stale (see README).
      HYPERDRIVE: bindings.hyperdrive({ id: "REPLACE_WITH_HYPERDRIVE_ID" }),
      PRODUCT_IMAGES: bindings.r2({
        name: "tokoonline",
        // With a token in .env, development uses the real bucket. Without one,
        // images go to a local simulation in .cloudflare/state.
        dev: { remote: Boolean(process.env.CLOUDFLARE_API_TOKEN) },
      }),
      JOBS: bindings.queue({ name: "toko-online-jobs" }),
      BETTER_AUTH_SECRET: bindings.secret(),
      BETTER_AUTH_URL: bindings.secret(),
    },
  },
});
