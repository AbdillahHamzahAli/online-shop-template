// Throwaway in-memory PostgreSQL for local development: bun run db:local [port]
// All data is lost when the process stops.
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

const host = "127.0.0.1";
const port = Number(process.argv[2] ?? 54329);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("Usage: bun run db:local [port]");
  process.exit(1);
}

type OnData = (data: Uint8Array) => void;
type Waiting = {
  connection: number;
  message: Uint8Array;
  onData: OnData;
  resolve: (bytes: number) => void;
  reject: (error: Error) => void;
};

const SYNC = Buffer.from("S\0\0\0\x04", "latin1");
const ROLLBACK = Buffer.from("Q\0\0\0\x0dROLLBACK\0", "latin1");
/** ReadyForQuery, not in a transaction. */
const READY_IDLE = Buffer.from("Z\0\0\0\x05I", "latin1");

/**
 * Replaces the queue of pglite-socket 0.3, which has the same methods but
 * switches between connections after any protocol message. PGlite is a single
 * PostgreSQL session, so the Parse of one connection could then be followed by
 * the Bind of another: queries failed or returned the wrong rows.
 *
 * Here a connection keeps the database until PostgreSQL reports that it is idle.
 */
class ConnectionQueue {
  private waiting: Waiting[] = [];
  private owner: number | null = null;
  private running = false;

  constructor(private db: PGlite) {}

  enqueue(connection: number, message: Uint8Array, onData: OnData) {
    return new Promise<number>((resolve, reject) => {
      this.waiting.push({ connection, message, onData, resolve, reject });
      void this.run();
    });
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    for (let next = this.next(); next; next = this.next()) {
      const { connection, message, onData, resolve, reject } = next;
      this.owner = connection;
      let bytes = 0;
      let tail = Buffer.alloc(0);
      try {
        await this.db.runExclusive(() =>
          this.db.execProtocolRawStream(message, {
            onRawData: (data) => {
              bytes += data.length;
              tail = Buffer.concat([tail, data]).subarray(-READY_IDLE.length);
              onData(data);
            },
          }),
        );
        resolve(bytes);
      } catch (error) {
        reject(error as Error);
      }
      if (tail.equals(READY_IDLE)) this.owner = null;
    }
    this.running = false;
  }

  private next(): Waiting | undefined {
    if (this.owner === null) return this.waiting.shift();
    const i = this.waiting.findIndex((w) => w.connection === this.owner);
    return i === -1 ? undefined : this.waiting.splice(i, 1)[0];
  }

  getQueueLength() {
    return this.waiting.length;
  }

  clearQueueForHandler(connection: number) {
    const dropped = this.waiting.filter((w) => w.connection === connection);
    this.waiting = this.waiting.filter((w) => w.connection !== connection);
    for (const w of dropped) w.reject(new Error("Connection closed"));
  }

  /** A connection closed: undo what it left unfinished and let others in. */
  async clearTransactionIfNeeded(connection: number) {
    if (this.owner !== connection) return;
    await this.enqueue(connection, SYNC, () => {});
    if (this.owner !== connection) return;
    await this.enqueue(connection, ROLLBACK, () => {});
  }
}

const db = new PGlite();
await migrate(drizzle(db), {
  migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
});
const server = new PGLiteSocketServer({ db, host, port, maxConnections: 100 });
Object.assign(server, { queryQueue: new ConnectionQueue(db) });
await server.start();

console.log(
  `Local database ready: postgres://postgres:postgres@${host}:${port}/postgres?sslmode=disable`,
);
