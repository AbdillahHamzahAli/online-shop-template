import { eq, sql } from "drizzle-orm";
import { UNSAFE_ErrorResponseImpl as ErrorResponseImpl } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { order } from "~/db/schema";
import { createAuth } from "~/lib/auth/auth.server";
import { logError, logRequestError } from "~/lib/server/log.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const logged = () => vi.mocked(console.error).mock.calls[0][0];
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => expect.unreachable(),
    (error: unknown) => error,
  );

it("writes the message, the fields, and the error as one object", () => {
  const cause = Object.assign(new Error("Refused"), { code: "ECONNREFUSED" });
  logError("It broke", { path: "/a" }, new TypeError("Oh no", { cause }));
  expect(logged()).toMatchObject({
    message: "It broke",
    path: "/a",
    error: {
      name: "TypeError",
      message: "Oh no",
      stack: expect.stringMatching(/^\s+at .*log\.server\.test/),
      cause: { message: "Refused", code: "ECONNREFUSED" },
    },
  });
});

it("keeps the query parameters of a failed query out of the log", async () => {
  const db = await createTestDb();
  const { order: created } = await createTestOrder(db);
  const error = await failure(
    db
      .update(order)
      // A line that looks like part of a stack trace.
      .set({ street: "Jl. Rahasia\n    at home", total: -1 })
      .where(eq(order.id, created.id)),
  );
  // Otherwise this test would prove nothing.
  expect(String(error)).toContain("Rahasia");

  logError("It broke", {}, new Error("Wrapped", { cause: error }));
  const text = JSON.stringify(logged());
  expect(text).toContain("Failed query: update");
  expect(text).toContain("23514");
  expect(text).not.toMatch(/Rahasia|at home/);
  expect(text).not.toContain(created.id);
});

it("leaves out the value that PostgreSQL could not read", async () => {
  const db = await createTestDb();
  const error = await failure(db.execute(sql`select ${"secret"}::uuid`));
  expect(String((error as Error).cause)).toContain("secret");
  logError("It broke", {}, error);
  expect(JSON.stringify(logged())).toContain("22P02");
  expect(JSON.stringify(logged())).not.toContain("secret");
});

it("survives an error that is its own cause", () => {
  const error = new Error("Loop");
  error.cause = error;
  logError("It broke", {}, error);
  expect(logged()).toMatchObject({ error: { message: "Loop" } });
});

it("hides IDs and the query string of a failed request", () => {
  const id = "82941a0d-4d88-4d3a-9095-4f2268d5c73e";
  const request = new Request(`http://shop.test/orders/${id}/pay?q=budi`);
  logRequestError(new Error("Oh no"), request);
  expect(logged()).toMatchObject({ method: "GET", path: "/orders/:id/pay" });
  expect(JSON.stringify(logged())).not.toMatch(/82941a0d|budi/);
});

it("only warns about requests that were refused", () => {
  const request = new Request("http://shop.test/wp-login.php");
  logRequestError(new ErrorResponseImpl(405, "Not Allowed", null), request);
  expect(console.error).not.toHaveBeenCalled();
  expect(console.warn).toHaveBeenCalledWith({
    step: "warning",
    message: "A request was refused",
    method: "GET",
    path: "/wp-login.php",
    status: 405,
  });
});

it("keeps emails out of the logs of Better Auth", async () => {
  const auth = createAuth({
    db: await createTestDb(),
    secret: "a-secret-that-is-long-enough-for-tests",
    baseURL: "http://shop.test",
  });
  await failure(
    auth.api.signInEmail({
      body: { email: "budi@example.test", password: "wrong-password" },
    }),
  );
  const calls = [
    ...vi.mocked(console.error).mock.calls,
    ...vi.mocked(console.warn).mock.calls,
  ];
  expect(calls).not.toEqual([]);
  expect(JSON.stringify(calls)).not.toContain("budi");
});
