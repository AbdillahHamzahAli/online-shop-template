import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Buat satu client per request. Workers tidak boleh memakai ulang koneksi
 * antar request; pooling antar request dikerjakan oleh Hyperdrive.
 */
export function createDb(connectionString: string) {
  return drizzle(new Pool({ connectionString, max: 5 }), { schema });
}

export type Db = ReturnType<typeof createDb>;
