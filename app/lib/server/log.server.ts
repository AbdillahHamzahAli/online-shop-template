import { AsyncLocalStorage } from "node:async_hooks";
import { isRouteErrorResponse } from "react-router";

/** What to search a log by. Never personal data, and never an `order.id`. */
type Fields = Record<
  string,
  string | number | boolean | string[] | null | undefined
>;

const sharedFields = new AsyncLocalStorage<Fields>();

/** Add fields to everything that is logged while `run` is busy. */
export function withLogFields<T>(fields: Fields, run: () => T): T {
  return sharedFields.run({ ...sharedFields.getStore(), ...fields }, run);
}

/**
 * Log something that happened as it should, such as a new order. Inside a
 * transaction, call it through `onCommit`.
 */
export function logEvent(message: string, fields: Fields = {}) {
  console.log({ message, ...sharedFields.getStore(), ...fields });
}

/**
 * Log a failure as one object, so Workers Logs can filter by its fields. Keep
 * `message` the same every time, and put what differs in `fields`. Cloudflare
 * Issues reports everything that is logged here.
 */
export function logError(message: string, fields: Fields = {}, error?: unknown) {
  console.error({
    message: withoutParams(message),
    ...sharedFields.getStore(),
    ...fields,
    ...(error !== undefined && { error: describeError(error) }),
  });
}

/** Log something unusual that nobody has to act on. */
export function logWarning(message: string, fields: Fields = {}) {
  console.warn({
    message: withoutParams(message),
    ...sharedFields.getStore(),
    ...fields,
  });
}

/** Log an error that React Router caught while it answered a request. */
export function logRequestError(error: unknown, request: Request) {
  const fields = {
    method: request.method,
    path: withoutIds(new URL(request.url).pathname),
  };
  if (!isRouteErrorResponse(error)) {
    logError("A request failed", fields, error);
  } else if (error.status < 500) {
    // Mostly bots that try addresses and methods that do not exist.
    logWarning("A request was refused", { ...fields, status: error.status });
  } else {
    logError(
      "A request failed",
      { ...fields, status: error.status },
      "error" in error ? error.error : undefined,
    );
  }
}

/** What an admin changed, e.g. `["price: 100000 -> 120000"]`. */
export function describeChanges<T extends object>(
  before: T,
  after: Partial<T>,
): string[] {
  return (Object.keys(after) as (keyof T & string)[]).flatMap((key) => {
    const [from, to] = [before[key], after[key]].map((value) =>
      value instanceof Date || (typeof value === "object" && value !== null)
        ? JSON.stringify(value)
        : String(value ?? "none"),
    );
    return from === to ? [] : [`${key}: ${from} -> ${to}`];
  });
}

type ErrorDescription = {
  name: string;
  message: string;
  code?: string;
  constraint?: string;
  stack?: string;
  cause?: ErrorDescription;
};

/** Causes of causes that are still described; an error can be its own cause. */
const MAX_CAUSES = 3;

function describeError(error: unknown, causes = MAX_CAUSES): ErrorDescription {
  if (!(error instanceof Error)) {
    return { name: typeof error, message: withoutParams(String(error)) };
  }
  const { name, message, stack, cause } = error;
  const code = readText(error, "code");
  return {
    name,
    // Class 22 of PostgreSQL quotes the value it could not read.
    message: code?.startsWith("22")
      ? "PostgreSQL could not read a value"
      : withoutParams(message),
    code,
    constraint: readText(error, "constraint"),
    stack: stack && readFrames(stack, message),
    cause:
      cause !== undefined && causes > 0
        ? describeError(cause, causes - 1)
        : undefined,
  };
}

function readText(error: Error, key: string): string | undefined {
  const value = (error as unknown as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

/** The stack without the message above it, which can hold personal data. */
function readFrames(stack: string, message: string): string {
  const start = stack.indexOf(message);
  const frames = start === -1 ? stack : stack.slice(start + message.length);
  return frames
    .split("\n")
    .filter((line) => /^\s+at /.test(line))
    .join("\n");
}

/**
 * Drizzle ends its messages with the query parameters, such as an address. The
 * query itself can be very long, and its start is enough to recognize it.
 */
function withoutParams(message: string): string {
  return message.replace(
    /(Failed query: )([\s\S]*?)\nparams: [\s\S]*/,
    (_, start: string, query: string) =>
      start + (query.length > 200 ? `${query.slice(0, 200)}...` : query),
  );
}

/** Whoever knows the ID of an order can open it. */
export function withoutIds(path: string): string {
  return path.replace(
    /[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/gi,
    ":id",
  );
}
