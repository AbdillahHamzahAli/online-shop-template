import { redirect, type RouterContextProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { logEvent, logRefusal } from "~/lib/server/log.server";
import { noteRedirect, traceRequest } from "~/lib/server/trace-request.server";

const ID = "82941a0d-4d88-4d3a-9095-4f2268d5c73e";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const logs = () => vi.mocked(console.log).mock.calls.map(([entry]) => entry);
const visit = (path: string, init?: RequestInit) =>
  new Request(`http://shop.test${path}`, init);
const ok = async () => new Response("ok");

function submit(path: string, body: string) {
  return visit(path, {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Content-Length": String(body.length),
    },
  });
}

/** Answers with a redirect, the way a route does. */
function redirectTo(request: Request, location: string) {
  const args = { request } as { request: Request; context: RouterContextProvider };
  return async () =>
    (await noteRedirect(args as never, async () => redirect(location))) as Response;
}

it("tells the story of a request under one trace ID", async () => {
  const request = submit("/checkout.data", "intent=place-order&email=budi%40a.test");
  const response = await traceRequest(request, async () => {
    // The action can still read the form.
    expect((await request.formData()).get("email")).toBe("budi@a.test");
    logEvent("An order was placed", { orderNumber: "TO1" });
    return redirectTo(request, `/orders/${ID}?a=b`)();
  });

  const shared = {
    traceId: response.headers.get("X-Trace-Id"),
    actor: { type: "guest" },
  };
  expect(logs()).toEqual([
    {
      ...shared,
      step: "request",
      message: "Request received",
      method: "POST",
      path: "/checkout",
      intent: "place-order",
    },
    {
      ...shared,
      step: "event",
      message: "An order was placed",
      orderNumber: "TO1",
    },
    {
      ...shared,
      step: "response",
      message: "Response sent",
      status: 302,
      redirectTo: "/orders/:id",
      durationMs: expect.any(Number),
    },
  ]);
  expect(shared.traceId).toMatch(/^[\da-f-]{36}$/);
});

it("keeps requests that run at the same time apart", async () => {
  const event = (name: string, wait: number) => async () => {
    await new Promise((resolve) => setTimeout(resolve, wait));
    logEvent(name);
    return new Response();
  };
  const [a, b] = await Promise.all([
    traceRequest(visit("/a"), event("a", 20)),
    traceRequest(visit("/b"), event("b", 5)),
  ]);
  const idOf = (name: string) =>
    logs().find(({ message }) => message === name).traceId;
  expect(idOf("a")).toBe(a.headers.get("X-Trace-Id"));
  expect(idOf("b")).toBe(b.headers.get("X-Trace-Id"));
  expect(idOf("a")).not.toBe(idOf("b"));
});

it("hides the secret address of a payment page", async () => {
  const request = visit(`/orders/${ID}/pay`, { method: "POST" });
  await traceRequest(request, redirectTo(request, "https://pay.test/secret?t=1"));
  expect(logs().at(-1)).toMatchObject({ redirectTo: "https://pay.test" });
  expect(JSON.stringify(logs())).not.toMatch(/secret|82941a0d/);
});

it("does not trust the intent, and leaves out the query string", async () => {
  await traceRequest(submit("/cart?q=budi", "intent=budi%40a.test"), ok);
  expect(logs()[0]).toMatchObject({ path: "/cart" });
  expect(logs()[0]).not.toHaveProperty("intent");
  expect(JSON.stringify(logs())).not.toContain("budi");
});

it("does not call a visitor of the admin pages a guest", async () => {
  await traceRequest(visit("/admin/orders"), ok);
  expect(logs()[0]).toMatchObject({ actor: { type: "unknown" } });
});

it("only logs images that could not be served", async () => {
  await traceRequest(visit("/images/a.webp"), ok);
  expect(logs()).toEqual([]);
  const missing = async () => new Response(null, { status: 404 });
  await traceRequest(visit("/images/b.webp"), missing);
  expect(logs()).toMatchObject([{ path: "/images/b.webp", status: 404 }]);
});

it("passes on answers without a body", async () => {
  const cached = async () => new Response(null, { status: 304 });
  expect((await traceRequest(visit("/a"), cached)).status).toBe(304);
});

it("logs a crash and lets it through", async () => {
  const crash = async () => {
    throw new Error("Oh no");
  };
  await expect(traceRequest(visit("/a"), crash)).rejects.toThrow("Oh no");
  expect(console.error).toHaveBeenCalledWith(
    expect.objectContaining({ step: "error", path: "/a" }),
  );
});

it("says why a change was refused", async () => {
  const refusal = { ok: false, formError: "The voucher is used up." };
  expect(await logRefusal(refusal)).toBe(refusal);
  await logRefusal(Promise.resolve({ ok: true }));
  expect(logs()).toEqual([
    {
      step: "validation",
      message: "The change was refused",
      ok: false,
      errors: { form: ["The voucher is used up."] },
    },
  ]);
});
