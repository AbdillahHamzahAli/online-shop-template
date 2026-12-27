import { eq } from "drizzle-orm";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { user } from "~/db/schema";
import { type Auth, createAuth } from "~/lib/auth/auth.server";
import { authContext } from "~/lib/server/context.server";
import { loader } from "~/routes/admin/login";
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

function openLogin(redirectTo: string, cookie?: string) {
  const url = new URL("http://localhost/admin/login");
  url.searchParams.set("redirectTo", redirectTo);
  const context = new RouterContextProvider();
  context.set(authContext, auth);
  return loader({
    request: new Request(url, { headers: cookie ? { cookie } : {} }),
    url,
    pattern: "/admin/login",
    params: {},
    context,
  });
}

describe("opening the login page", () => {
  it("shows the form to anonymous visitors", async () => {
    expect(await openLogin("/admin/products")).toEqual({ shopperEmail: null });
  });

  it("names the account of a signed-in shopper instead of redirecting", async () => {
    const cookie = await signUp("shopper@example.test", "user");
    expect(await openLogin("/admin/products", cookie)).toEqual({
      shopperEmail: "shopper@example.test",
    });
  });

  it("sends a signed-in admin on, but never to another site", async () => {
    const cookie = await signUp("owner@example.test", "admin");
    const visit = (target: string) =>
      openLogin(target, cookie).then(
        () => expect.unreachable(),
        (response: Response) => response.headers.get("location"),
      );
    expect(await visit("/admin/products?page=2")).toBe("/admin/products?page=2");
    expect(await visit("//evil.com")).toBe("/admin");
  });
});
