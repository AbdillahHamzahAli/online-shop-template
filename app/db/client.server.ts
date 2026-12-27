import { drizzle } from "drizzle-orm/node-postgres";
import { DatabaseError, Pool, type PoolClient } from "pg";
import { logWarning } from "~/lib/server/log.server";
import * as schema from "./schema";

/** How long to wait before each new attempt to connect. */
const RETRY_DELAYS_MS = [200, 800];

type ConnectCallback = Parameters<Pool["connect"]>[0];

/**
 * Tries again when a connection cannot be made. That is always safe, because
 * nothing was sent yet. A connection that breaks later is not repaired: its
 * query may have been carried out.
 */
class RetryingPool extends Pool {
  connect(): Promise<PoolClient>;
  connect(callback: ConnectCallback): void;
  connect(callback?: ConnectCallback): Promise<PoolClient> | void {
    const connected = this.connectWithRetries();
    if (!callback) return connected;
    connected.then(
      (client) => callback(undefined, client, (error) => client.release(error)),
      (error) => callback(error, undefined, () => {}),
    );
  }

  private async connectWithRetries(): Promise<PoolClient> {
    for (const delay of RETRY_DELAYS_MS) {
      try {
        return await super.connect();
      } catch (error) {
        // PostgreSQL itself refused, e.g. because of a wrong password.
        if (error instanceof DatabaseError) throw error;
        logWarning("The database could not be reached, trying again", {
          reason: error instanceof Error ? error.message : String(error),
        });
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    return super.connect();
  }
}

/**
 * Create one client per request. Workers must not reuse connections across
 * requests; Hyperdrive handles pooling between them.
 */
export function createDb(connectionString: string) {
  return drizzle(new RetryingPool({ connectionString, max: 5 }), { schema });
}

export type Db = ReturnType<typeof createDb>;
