import { type AddressInfo, connect, createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createDb } from "~/db/client.server";

const DATABASE_PORT = 54_391;
let database: PGLiteSocketServer;
/** How many of the next connections are dropped before they reach it. */
let drops = 0;
let connections = 0;

const proxy = createServer((socket) => {
  connections++;
  socket.on("error", () => {});
  if (drops-- > 0) return void socket.destroy();
  const target = connect(DATABASE_PORT, "127.0.0.1");
  target.on("error", () => socket.destroy());
  socket.on("close", () => target.destroy());
  socket.pipe(target).pipe(socket);
});

beforeAll(async () => {
  database = new PGLiteSocketServer({
    db: await PGlite.create(),
    host: "127.0.0.1",
    port: DATABASE_PORT,
  });
  await database.start();
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
});
afterAll(async () => {
  proxy.close();
  await database.stop();
});
beforeEach(() => {
  connections = 0;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

async function withDb<T>(run: (db: ReturnType<typeof createDb>) => Promise<T>) {
  const { port } = proxy.address() as AddressInfo;
  const db = createDb(
    `postgres://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`,
  );
  try {
    return await run(db);
  } finally {
    await db.$client.end();
  }
}

it("connects again when a connection is dropped", async () => {
  drops = 2;
  const { rows } = await withDb((db) => db.execute(sql`select 1 as one`));
  expect(rows).toEqual([{ one: 1 }]);
  expect(connections).toBe(3);
  expect(console.warn).toHaveBeenCalledTimes(2);
});

it("does so for transactions too", async () => {
  drops = 1;
  const { rows } = await withDb((db) =>
    db.transaction((tx) => tx.execute(sql`select 2 as two`)),
  );
  expect(rows).toEqual([{ two: 2 }]);
});

it("gives up when the database stays away", async () => {
  drops = 100;
  await expect(
    withDb((db) => db.execute(sql`select 1`)),
  ).rejects.toThrow("Failed query");
  expect(connections).toBe(3);
  drops = 0;
});

it("does not repeat a query that failed", async () => {
  await expect(
    withDb((db) => db.execute(sql`select 1 / 0`)),
  ).rejects.toThrow("Failed query");
  expect(connections).toBe(1);
  expect(console.warn).not.toHaveBeenCalled();
});
