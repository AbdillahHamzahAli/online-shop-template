import { isRouteErrorResponse } from "react-router";

/** Reports of one page, until it is loaded again. */
const MAX_REPORTS = 5;
const reported = new Set<string>();

/** Send an error to the server log. It never throws and never waits. */
export function reportBrowserError(error: unknown) {
  // The server logged its own errors already, and sends them without details.
  if (isRouteErrorResponse(error) || !(error instanceof Error)) return;
  const { name, message, stack } = error;
  if (message === "Unexpected Server Error") return;
  // In development, the server does send them with details.
  if (message.startsWith("Failed query: ")) return;
  // Not our code.
  if (stack?.includes("-extension://")) return;

  const key = `${name}: ${message}`;
  if (reported.has(key) || reported.size >= MAX_REPORTS) return;
  reported.add(key);

  void fetch("/api/browser-errors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: name.slice(0, 100),
      message: message.slice(0, 500),
      stack: stack?.slice(0, 4000),
      // Without the query string, which can hold what someone typed.
      path: location.pathname.slice(0, 500),
    }),
    // Also when the visitor leaves the page.
    keepalive: true,
  }).catch(() => {});
}
