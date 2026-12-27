import { createContext } from "react";

/** Every answer of the server says under which trace ID it was logged. */
export const TRACE_HEADER = "X-Trace-Id";

/** Short enough to read out. Searching the log for it finds the trace ID. */
export function toErrorCode(traceId: string): string {
  return traceId.slice(0, 8);
}

/** Reads the code of the request that failed last, if the last one failed. */
export const ErrorCodeContext = createContext<() => string | undefined>(
  () => undefined,
);

declare global {
  interface Window {
    /** Set by `app/entry.server.tsx` in a page that failed. */
    errorCode?: string;
  }
}

/**
 * Keep `window.errorCode` right when React Router loads data. It hides the
 * answer from the error page, so this reads the header on the way.
 */
export function watchErrorCodes() {
  const { fetch } = window;
  window.fetch = async (...args) => {
    const [target] = args;
    const address = target instanceof Request ? target.url : String(target);
    if (!address.split("?")[0].endsWith(".data")) return fetch(...args);

    window.errorCode = undefined;
    const response = await fetch(...args);
    const traceId = response.headers.get(TRACE_HEADER);
    if (response.status >= 500 && traceId) {
      window.errorCode = toErrorCode(traceId);
    }
    return response;
  };
}
