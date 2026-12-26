import type { Db } from "~/db/client.server";
import type { Config } from "./config.server";
import { expireOrders } from "./payments/expire-orders.server";

/** Runs every 10 minutes; see `triggers` in cloudflare.config.ts. */
export async function runScheduledJobs(db: Db, config: Config) {
  await expireOrders(db, config);
}
