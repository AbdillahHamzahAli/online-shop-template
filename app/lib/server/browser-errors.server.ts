import { z } from "zod";
import { logWarning, withoutIds } from "./log.server";

/** More than the browser sends; see `app/lib/report-browser-error.ts`. */
export const MAX_REPORT_BYTES = 16 * 1024;

export const browserErrorSchema = z.object({
  name: z.string().max(100),
  message: z.string().max(500),
  stack: z.string().max(4000).optional(),
  path: z.string().max(500),
});

/**
 * Only a warning, because anyone can send these. The text comes from outside,
 * so what looks like personal data is taken out.
 */
export function logBrowserError(report: z.output<typeof browserErrorSchema>) {
  const { name, message, stack, path } = report;
  logWarning("An error happened in the browser", {
    page: clean(path),
    errorName: clean(name),
    errorMessage: clean(message),
    errorStack: stack && clean(stack),
  });
}

function clean(text: string): string {
  return withoutIds(text)
    .replace(/\?[^\s:)]*/g, "")
    .replace(/[^\s@"'<>(]+@[^\s@"'<>)]+\.[^\s@"'<>)]+/g, ":email")
    .replace(/\+?\d{9,}/g, ":number");
}
