import { describeError, logStep, shorten } from "./log.server";

const SLOW_MS = 500;
const MAX_SQL_LENGTH = 500;

/**
 * Log a query that changes data once it is finished. A query that only reads is
 * logged when it fails or is slow. The values are never logged: they are not
 * part of `sql`, which only has `$1`, `$2`, and so on.
 */
export function logQuery(
  sql: string,
  finished: Promise<{ rowCount: number | null }>,
) {
  const startedAt = Date.now();
  const { operation, table } = describeQuery(sql);
  const describe = (ok: boolean) => ({
    operation,
    table,
    sql: shorten(sql, MAX_SQL_LENGTH),
    ok,
    durationMs: Date.now() - startedAt,
  });

  finished.then(
    ({ rowCount }) => {
      const fields = { ...describe(true), rows: rowCount ?? undefined };
      if (fields.durationMs >= SLOW_MS) {
        logStep("query", "Query was slow", fields, "warn");
      } else if (operation !== "select" && operation !== "begin") {
        logStep("query", "Query finished", fields);
      }
    },
    (error) => {
      const { message, code, constraint } = describeError(error);
      // Only a warning: a duplicate name, for example, is expected.
      logStep(
        "query",
        "Query failed",
        { ...describe(false), error: { message, code, constraint } },
        "warn",
      );
    },
  );
}

/** Drizzle quotes every table, unlike the `update` of `for update`. */
const CHANGE = /\b(insert into|update|delete from)\s+"(\w+)"/i;

function describeQuery(sql: string): { operation: string; table?: string } {
  const [first = ""] = /\w+/.exec(sql.toLowerCase()) ?? [];
  // `with` can start both kinds.
  const change = first === "select" ? null : CHANGE.exec(sql);
  if (change) {
    return { operation: change[1].toLowerCase().split(" ")[0], table: change[2] };
  }
  return {
    operation: first === "with" ? "select" : first,
    table: /\bfrom\s+"(\w+)"/i.exec(sql)?.[1],
  };
}
