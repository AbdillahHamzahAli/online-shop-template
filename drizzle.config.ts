import { defineConfig } from "drizzle-kit";

// DATABASE_URL takes precedence so production migrations can use another URL.
const url =
  process.env.DATABASE_URL ||
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE;

export default defineConfig({
  dialect: "postgresql",
  schema: "./app/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: url ?? "" },
  strict: true,
});
