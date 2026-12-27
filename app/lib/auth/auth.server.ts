import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { admin } from "better-auth/plugins";
import type { Db } from "~/db/client.server";
import * as schema from "~/db/schema";
import { logError, logEvent, logWarning } from "~/lib/server/log.server";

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
    databaseHooks: {
      user: {
        create: {
          after: async ({ id }) =>
            logEvent("An account was created", { userId: id }),
        },
      },
      session: {
        create: {
          after: async ({ userId }) => logEvent("Someone signed in", { userId }),
        },
        delete: {
          after: async ({ userId }) => logEvent("A session ended", { userId }),
        },
      },
    },
    hooks: {
      after: createAuthMiddleware(async ({ path, context: { returned } }) => {
        if (path.startsWith("/sign-in/") && isAPIError(returned)) {
          logWarning("A sign-in failed", { reason: returned.body?.code });
        }
      }),
    },
    // Its own logger prints emails and whole database errors.
    logger: {
      log(level, message, ...details) {
        const error = details.find((detail) => detail instanceof Error);
        if (level === "error") logError(`Better Auth: ${message}`, {}, error);
        else logWarning(`Better Auth: ${message}`);
      },
    },
    plugins: [admin()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Better Auth stores several roles as one comma-separated string. */
export function hasAdminRole(role: string | null | undefined): boolean {
  return role?.split(",").some((r) => r.trim() === "admin") ?? false;
}
