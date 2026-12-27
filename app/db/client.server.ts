import { drizzle } from "drizzle-orm/node-postgres";
import { Client, DatabaseError, Pool, type PoolClient } from "pg";
import { logQuery } from "~/lib/server/log-query.server";
import { logWarning } from "~/lib/server/log.server";
import * as schema from "./schema";

/** How long to wait before each new attempt to connect. */
const RETRY_DELAYS_MS = [200, 800];

type ConnectCallback = Parameters<Pool["connect"]>[0];

type QueryResultCount = { rowCount: number | null };

/** Every query goes through this, also those inside a transaction. */
class LoggingClient extends Client {
  // The original has seven overloads, and all of them pass through unchanged.
  query(...args: any[]): any {
    const [config] = args;
    const sql: string = typeof config === "string" ? config : config.text;
    const callback = args.at(-1);
    if (typeof callback !== "function") {
      const result = super.query(...(args as [string]));
      logQuery(sql, result);
      return result;
    }
    // `Pool.query` calls it this way.
    const finished = new Promise<QueryResultCount>((resolve, reject) => {
      args[args.length - 1] = (error: unknown, result: QueryResultCount) => {
        if (error) reject(error);
        else resolve(result);
        callback(error, result);
      };
    });
    logQuery(sql, finished);
    return super.query(...(args as [string]));
  }
}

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
  return drizzle(new RetryingPool({ connectionString, max: 5, Client: LoggingClient }), { schema });
}

export type Db = ReturnType<typeof createDb>;
