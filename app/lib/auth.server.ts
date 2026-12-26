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
    // Better Auth enables this only when NODE_ENV is "production", which is
    // not set on Workers. Counts are kept in memory, separately per isolate.
    rateLimit: { enabled: import.meta.env.PROD },
    advanced: {
      // Set by Cloudflare. Clients can forge the default, `x-forwarded-for`.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    plugins: [admin()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Better Auth stores several roles as one comma-separated string. */
export function hasAdminRole(role: string | null | undefined): boolean {
  return role?.split(",").some((r) => r.trim() === "admin") ?? false;
}
