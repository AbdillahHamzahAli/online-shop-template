// Only used by `bun run auth:generate`; never deployed.
import type { Db } from "../app/db/client.server";
import { createAuth } from "../app/lib/auth/auth.server";

export const auth = createAuth({
  db: {} as Db,
  secret: "schema-generation-only-not-a-real-secret",
  baseURL: "http://localhost:5173",
});
