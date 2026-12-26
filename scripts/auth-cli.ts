// Hanya untuk `bun run auth:generate`; tidak ikut di-deploy.
import type { Db } from "../app/db/client.server";
import { createAuth } from "../app/lib/auth.server";

export const auth = createAuth({
  db: {} as Db,
  secret: "hanya-untuk-generate-skema-bukan-rahasia",
  baseURL: "http://localhost:5173",
});
