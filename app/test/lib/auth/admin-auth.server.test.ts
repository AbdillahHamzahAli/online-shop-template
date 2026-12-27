import { eq } from "drizzle-orm";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { user } from "~/db/schema";
import { requireAdmin } from "~/lib/auth/admin-auth.server";
import { type Auth, createAuth } from "~/lib/auth/auth.server";
import { adminContext, authContext } from "~/lib/server/context.server";
import { logEvent } from "~/lib/server/log.server";
import { withTrace } from "~/lib/server/trace.server";
import { createTestDb } from "~/test/db.server";

let db: Db;
let auth: Auth;

beforeAll(async () => {
  db = await createTestDb();
  auth = createAuth({
    db,
    secret: "test-only-secret-that-is-long-enough",
    baseURL: "http://localhost",
  });
});

/** Create a user with this role and return their session cookie. */
async function signUp(email: string, role: string) {
  const { headers } = await auth.api.signUpEmail({
    body: { name: "Test", email, password: "a-long-password" },
    returnHeaders: true,
  });
  await db.update(user).set({ role }).where(eq(user.email, email));
  return headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

async function runGuard(cookie?: string) {
  const context = new RouterContextProvider();
  context.set(authContext, auth);
  await requireAdmin(
    {
      request: new Request("http://localhost/admin/products.data?q=a%26b", {
        headers: cookie ? { cookie } : {},
      }),
      url: new URL("http://localhost/admin/products?q=a%26b"),
      pattern: "/admin/products",
      params: {},
      context,
    },
    async () => {
      logEvent("Something changed");
      return new Response();
    },
  );
  return context;
}

describe("requireAdmin", () => {
  it("sends anonymous visitors to the login page and back afterwards", async () => {
    const response: Response = await runGuard().then(
      () => expect.unreachable(),
      (thrown) => thrown,
    );
    expect(response.status).toBe(302);
    const location = new URL(
      response.headers.get("location")!,
      "http://localhost",
    );
    expect(location.pathname).toBe("/admin/login");
    expect(location.searchParams.get("redirectTo")).toBe(
      "/admin/products?q=a%26b",
    );
  });

  it.each(["user", "user,administrator"])(
    "refuses role %j with a 403",
    async (role) => {
      const cookie = await signUp(`${role.length}@refused.test`, role);
      await expect(runGuard(cookie)).rejects.toMatchObject({
        init: { status: 403 },
      });
    },
  );

  it.each(["admin", "user,admin"])("accepts role %j", async (role) => {
    const email = `${role.length}@accepted.test`;
    const context = await runGuard(await signUp(email, role));
    expect(context.get(adminContext).email).toBe(email);
  });

  it("adds the admin to what is logged for the request", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const cookie = await signUp("log@example.test", "admin");
    const context = await withTrace({ type: "unknown" }, () =>
      runGuard(cookie),
    );
    expect(log).toHaveBeenLastCalledWith({
      traceId: expect.any(String),
      step: "event",
      message: "Something changed",
      actor: { type: "admin", id: context.get(adminContext).id },
    });
    log.mockRestore();
  });
});
