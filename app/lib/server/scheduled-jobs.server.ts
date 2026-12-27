import type { Db } from "~/db/client.server";
import { expireOrders } from "~/lib/payments/expire-orders.server";
import type { Config } from "./config.server";
import { logEvent } from "./log.server";

/** Runs every 10 minutes; see `triggers` in cloudflare.config.ts. */
export async function runScheduledJobs(db: Db, config: Config) {
  const startedAt = Date.now();
  const summary = await expireOrders(db, config);
  logEvent("The scheduled jobs ran", {
    ...summary,
    durationMs: Date.now() - startedAt,
  });
}
