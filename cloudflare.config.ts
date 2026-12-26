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
      // Buat dengan caching mati, supaya stok dan harga tidak basi (lihat README).
      HYPERDRIVE: bindings.hyperdrive({ id: "GANTI_DENGAN_ID_HYPERDRIVE" }),
      PRODUCT_IMAGES: bindings.r2({ name: "toko-online-product-images" }),
      JOBS: bindings.queue({ name: "toko-online-jobs" }),
      BETTER_AUTH_SECRET: bindings.secret(),
      BETTER_AUTH_URL: bindings.secret(),
    },
  },
});
