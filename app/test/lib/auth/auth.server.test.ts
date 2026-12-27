import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { createAuth } from "~/lib/auth/auth.server";
import { createTestDb } from "~/test/db.server";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** Fail to sign in several times and return the HTTP statuses. */
async function guessPasswords(headers: (attempt: number) => HeadersInit) {
  const auth = createAuth({
    db,
    secret: "test-only-secret-that-is-long-enough",
    baseURL: "http://localhost",
  });
  const statuses = [];
  for (let attempt = 1; attempt <= 4; attempt++) {
    const request = new Request("http://localhost/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers(attempt) },
      body: JSON.stringify({ email: "a@example.test", password: "wrong" }),
    });
    statuses.push((await auth.handler(request)).status);
  }
  return statuses;
}

describe("sign-in rate limit in production", () => {
  it("stops repeated attempts from one address, whatever x-forwarded-for says", async () => {
    vi.stubEnv("PROD", true);
    const statuses = await guessPasswords((attempt) => ({
      "cf-connecting-ip": "203.0.113.1",
      "x-forwarded-for": `198.51.100.${attempt}`,
    }));
    expect(statuses).toEqual([401, 401, 401, 429]);
  });

  it("counts each address separately", async () => {
    vi.stubEnv("PROD", true);
    const statuses = await guessPasswords((attempt) => ({
      "cf-connecting-ip": `203.0.113.${10 + attempt}`,
    }));
    expect(statuses).toEqual([401, 401, 401, 401]);
  });
});
