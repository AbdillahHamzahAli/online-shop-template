import { afterEach, beforeEach, expect, it, vi } from "vitest";

const send = vi.fn(async (_url: string, _init: RequestInit) => new Response());
let report: (error: unknown) => void;

beforeEach(async () => {
  vi.stubGlobal("fetch", send);
  vi.stubGlobal("location", { pathname: "/cart", search: "?q=budi" });
  // What was reported is kept per page load.
  vi.resetModules();
  report = (await import("~/lib/report-browser-error")).reportBrowserError;
});
afterEach(() => {
  vi.unstubAllGlobals();
  send.mockClear();
});

it("sends an error once, without the query string", () => {
  report(new TypeError("Oh no"));
  report(new TypeError("Oh no"));
  expect(send).toHaveBeenCalledOnce();
  const body = JSON.parse(String(send.mock.calls[0][1].body));
  expect(body).toMatchObject({
    name: "TypeError",
    message: "Oh no",
    path: "/cart",
  });
});

it("stops after a few different errors", () => {
  for (let i = 0; i < 20; i++) report(new Error(`Error ${i}`));
  expect(send).toHaveBeenCalledTimes(5);
});

it("skips what the server logged, extensions, and things that are no error", () => {
  report(new Error("Unexpected Server Error"));
  report(new Error("Failed query: select 1\nparams: secret"));
  report({ status: 404, statusText: "", internal: false, data: null });
  report(undefined);
  const foreign = new Error("Not ours");
  foreign.stack = "Error: Not ours\n    at chrome-extension://abc/a.js:1:1";
  report(foreign);
  expect(send).not.toHaveBeenCalled();
});

it("does not fail when the report gets lost", async () => {
  send.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  expect(() => report(new Error("Oh no"))).not.toThrow();
});
