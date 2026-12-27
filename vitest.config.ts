import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["app/test/**/*.test.{ts,tsx}"],
    globalSetup: "./app/test/db-template.ts",
  },
});
