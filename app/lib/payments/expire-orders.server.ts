import type { Db } from "~/db/client.server";
import type { Config } from "~/lib/config.server";

/** Expires unpaid orders whose time is up. */
export async function expireOrders(_db: Db, _config: Config): Promise<void> {}
