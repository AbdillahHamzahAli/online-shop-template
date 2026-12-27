import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    // The code under test logs a lot; only failed tests show it.
    silent: "passed-only",
    include: ["app/test/**/*.test.{ts,tsx}"],
    globalSetup: "./app/test/db-template.ts",
  },
});
