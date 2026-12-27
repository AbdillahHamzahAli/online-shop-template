import type { MiddlewareFunction } from "react-router";
import { TRACE_HEADER } from "~/lib/error-code";
import { logError, logStep, readPath, withoutIds } from "./log.server";
import { getTrace, setRedirect, withTrace } from "./trace.server";

/** One page asks for many of these, so only refusals and failures are logged. */
const QUIET_PATHS = /^\/(images\/|__manifest$)/;
/** Below these, a visitor may be an admin or another service. */
const UNKNOWN_VISITORS = /^\/(admin|api)(\/|$)/;
/** No form that has an intent comes near this. */
const MAX_FORM_BYTES = 64 * 1024;

/** Log a request when it comes in and when it is answered. */
export function traceRequest(
  request: Request,
  handle: () => Promise<Response>,
): Promise<Response> {
  const path = readPath(request);
  const isQuiet = QUIET_PATHS.test(path);
  const type = UNKNOWN_VISITORS.test(path) ? "unknown" : "guest";

  return withTrace({ type }, async () => {
    const startedAt = Date.now();
    const { method } = request;
    if (!isQuiet) {
      const intent = await readIntent(request);
      logStep("request", "Request received", { method, path, intent });
    }

    let response: Response;
    try {
      response = await handle();
    } catch (error) {
      logError("A request failed", { method, path }, error);
      throw error;
    }

    const { status } = response;
    if (!isQuiet || status >= 400) {
      logStep("response", "Response sent", {
        // The request itself was not logged.
        ...(isQuiet && { method, path }),
        status,
        redirectTo: getTrace()?.redirectTo,
        durationMs: Date.now() - startedAt,
      });
    }
    // A copy, because the headers of some responses cannot be changed.
    const answer = new Response(response.body, response);
    answer.headers.set(TRACE_HEADER, getTrace()?.id ?? "");
    return answer;
  });
}

/**
 * Remember where a redirect goes. React Router moves the address into the body
 * when the browser asked for data, so it cannot be read afterwards.
 */
export const noteRedirect: MiddlewareFunction<Response> = async (
  { request },
  next,
) => {
  const response = await next();
  const location = response.headers.get("Location");
  if (location) {
    const from = new URL(request.url);
    const to = new URL(location, from);
    // The address of a payment page is a secret of the shopper.
    setRedirect(to.origin === from.origin ? withoutIds(to.pathname) : to.origin);
  }
  return response;
};

/** Which button was pressed, for a page whose form can do several things. */
async function readIntent(request: Request): Promise<string | undefined> {
  const type = request.headers.get("Content-Type") ?? "";
  const length = Number(request.headers.get("Content-Length") ?? Infinity);
  if (
    request.method !== "POST" ||
    !type.startsWith("application/x-www-form-urlencoded") ||
    length > MAX_FORM_BYTES
  ) {
    return undefined;
  }
  try {
    const form = new URLSearchParams(await request.clone().text());
    const intent = form.get("intent") ?? "";
    // Anyone can send anything here.
    return /^[a-z-]{1,40}$/.test(intent) ? intent : undefined;
  } catch {
    // The visitor left while sending it.
    return undefined;
  }
}
