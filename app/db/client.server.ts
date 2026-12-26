import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Create one client per request. Workers must not reuse connections across
 * requests; Hyperdrive handles pooling between them.
 */
export function createDb(connectionString: string) {
  return drizzle(new Pool({ connectionString, max: 5 }), { schema });
}

export type Db = ReturnType<typeof createDb>;
