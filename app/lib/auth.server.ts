import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import type { Db } from "~/db/client.server";
import * as schema from "~/db/schema";

type AuthConfig = { db: Db; secret: string; baseURL: string };

export function createAuth({ db, secret, baseURL }: AuthConfig) {
  return betterAuth({
    secret,
    baseURL,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true },
    plugins: [admin()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
