import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    dbTemplatePath: string;
  }
}

/**
 * Creating a PostgreSQL data directory takes over a second, loading a copy a
 * fraction of that. So Vitest creates a migrated one once per run, and
 * `createTestDb` loads it.
 */
export default async function setup(project: TestProject) {
  const client = new PGlite();
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  const dump = await client.dumpDataDir("none");
  await client.close();

  const directory = await mkdtemp(join(tmpdir(), "toko-online-test-"));
  const path = join(directory, "db.tar");
  await writeFile(path, Buffer.from(await dump.arrayBuffer()));
  project.provide("dbTemplatePath", path);

  return () => rm(directory, { recursive: true });
}
