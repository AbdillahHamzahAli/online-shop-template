import { describe, expect, it } from "vitest";
import { safeAdminRedirect } from "~/lib/auth/redirect";

describe("safeAdminRedirect", () => {
  it.each([
    "/admin",
    "/admin/categories",
    "/admin/products?q=a%26b&page=2",
    "/admin/products/1/images#upload",
  ])("keeps the admin page %j", (target) => {
    expect(safeAdminRedirect(target)).toBe(target);
  });

  it.each([
    null,
    "",
    "/",
    "/adminfoo",
    "/api/auth/sign-out",
    "//evil.com",
    "//evil.com/admin",
    "/\\evil.com",
    "\\\\evil.com/admin",
    "/\t/evil.com/admin",
    "/admin/../..//evil.com",
    "/admin/%2e%2e//evil.com",
    "/admin/..\\..\\\\evil.com",
    "https://evil.com/admin",
    "https:evil.com/admin",
    "http://localhost/admin/products",
    "javascript:alert(1)",
    "http://",
  ])("refuses %j", (target) => {
    expect(safeAdminRedirect(target)).toBe("/admin");
  });

  it.each([
    "/admin/login",
    "/admin/login/",
    "/admin/LOGIN",
    "/admin/x/../login?redirectTo=/admin/login",
  ])("does not loop back to the login page with %j", (target) => {
    expect(safeAdminRedirect(target)).toBe("/admin");
  });
});
