import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { browserErrorLimitContext } from "~/lib/server/context.server";
import { action } from "~/routes/api.browser-errors";

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const report = {
  name: "TypeError",
  message: "x is undefined",
  stack: "TypeError: x is undefined\n    at f (http://shop.test/assets/a.js:1:2)",
  path: "/products",
};

async function send(
  body: unknown,
  { site = "same-origin", success = true, length = 500 } = {},
) {
  const context = new RouterContextProvider();
  context.set(browserErrorLimitContext, { limit: async () => ({ success }) });
  const request = new Request("http://shop.test/api/browser-errors", {
    method: "POST",
    headers: { "Sec-Fetch-Site": site, "Content-Length": String(length) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const response = await action({ request, context, params: {} } as never);
  return response.status;
}

it("logs what went wrong and on which page", async () => {
  expect(await send(report)).toBe(204);
  expect(console.warn).toHaveBeenCalledExactlyOnceWith({
    step: "warning",
    message: "An error happened in the browser",
    page: "/products",
    errorName: "TypeError",
    errorMessage: "x is undefined",
    errorStack: report.stack,
  });
});

it("takes out what looks like personal data", async () => {
  const id = "82941a0d-4d88-4d3a-9095-4f2268d5c73e";
  await send({
    ...report,
    message: "budi@example.test 081234567890 /products?q=secret failed",
    path: `/orders/${id}`,
  });
  expect(vi.mocked(console.warn).mock.calls[0][0]).toMatchObject({
    page: "/orders/:id",
    errorMessage: ":email :number /products failed",
  });
});

it.each([
  ["another website", report, { site: "cross-site" }, 403],
  ["too many reports", report, { success: false }, 429],
  ["a report that is too large", report, { length: 1_000_000 }, 413],
  ["something that is not JSON", "{", {}, 400],
  ["a field that is too long", { ...report, message: "x".repeat(501) }, {}, 400],
])("refuses %s", async (_, body, options, status) => {
  expect(await send(body, options)).toBe(status);
  expect(console.warn).not.toHaveBeenCalled();
});
