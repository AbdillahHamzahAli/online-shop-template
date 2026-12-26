import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

import { cloudflare } from "@cloudflare/vite-plugin";

// Find every dependency at startup. Otherwise the dev server finds some only
// when a page first opens, and then reloads while the page is in use.
const optimizeDeps = {
  entries: ["app/**/*.{ts,tsx}", "!app/**/*.test.{ts,tsx}", "!app/test/**"],
};

export default defineConfig({
  plugins: [tailwindcss(), reactRouter(), cloudflare({
    viteEnvironment: {
      name: "ssr"
    }
  })],
  environments: {
    client: { optimizeDeps },
    ssr: { optimizeDeps },
  },
  resolve: {
    tsconfigPaths: true,
  },
});
