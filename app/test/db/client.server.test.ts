import { type AddressInfo, connect, createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createDb } from "~/db/client.server";
import { withTrace } from "~/lib/server/trace.server";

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
  expect(console.warn).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      step: "query",
      message: "Query failed",
      ok: false,
      error: expect.objectContaining({ code: "22012" }),
    }),
  );
});

it("logs what each change did, but never its values", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await withTrace({ type: "guest" }, () =>
    withDb(async (db) => {
      await db.execute(sql`create table "person" ("name" text unique)`);
      await db.transaction(async (tx) => {
        await tx.execute(sql`insert into "person" values (${"Budi"}), (${"Ani"})`);
        await tx.execute(sql`select * from "person" for update`);
      });
      await db.execute(sql`delete from "person" where "name" = ${"Budi"}`);
      await db.execute(sql`insert into "person" values (${"Ani"})`).catch(() => {});
    }),
  );
  // The test database takes one connection at a time, so it may be busy first.
  const logs = [...log.mock.calls, ...vi.mocked(console.warn).mock.calls]
    .map(([entry]) => entry)
    .filter(({ step }) => step === "query");
  expect(logs).toMatchObject([
    { operation: "create" },
    { operation: "insert", table: "person", ok: true, rows: 2 },
    { operation: "commit" },
    {
      step: "query",
      message: "Query finished",
      actor: { type: "guest" },
      operation: "delete",
      table: "person",
      sql: 'delete from "person" where "name" = $1',
      ok: true,
      rows: 1,
      durationMs: expect.any(Number),
    },
    { operation: "insert", ok: false, error: { code: "23505" } },
  ]);
  expect(new Set(logs.map(({ traceId }) => traceId)).size).toBe(1);
  expect(JSON.stringify(logs)).not.toMatch(/Budi|Ani/);
});
