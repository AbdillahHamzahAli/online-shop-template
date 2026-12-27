import { data } from "react-router";
import {
  browserErrorSchema,
  logBrowserError,
  MAX_REPORT_BYTES,
} from "~/lib/server/browser-errors.server";
import { browserErrorLimitContext } from "~/lib/server/context.server";
import type { Route } from "./+types/api.browser-errors";

const answer = (status: number) => new Response(null, { status });

export function loader() {
  throw data(null, { status: 404 });
}

/** Browsers report their errors here; see `app/lib/report-browser-error.ts`. */
export async function action({ request, context }: Route.ActionArgs) {
  // Keeps other websites out. A script can still pretend, hence the limit.
  if (request.headers.get("Sec-Fetch-Site") !== "same-origin") {
    return answer(403);
  }
  const { success } = await context.get(browserErrorLimitContext).limit({
    key: request.headers.get("CF-Connecting-IP") ?? "unknown",
  });
  if (!success) return answer(429);

  const length = Number(request.headers.get("Content-Length") ?? NaN);
  if (!(length <= MAX_REPORT_BYTES)) return answer(413);
  const report = browserErrorSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!report.success) return answer(400);
  logBrowserError(report.data);
  return answer(204);
}
