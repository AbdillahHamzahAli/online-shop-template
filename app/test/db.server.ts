import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { inject } from "vitest";
import type { Db } from "~/db/client.server";
import * as schema from "~/db/schema";

/** A migrated, empty, in-memory database for one test or test file. */
export async function createTestDb(): Promise<Db> {
  const template = await readFile(inject("dbTemplatePath"));
  const client = new PGlite({ loadDataDir: new Blob([template]) });
  // Same Drizzle query API as production; only the driver underneath differs.
  return drizzle(client, { schema }) as unknown as Db;
}
