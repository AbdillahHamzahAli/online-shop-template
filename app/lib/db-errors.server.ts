const UNIQUE_VIOLATION = "23505";

/**
 * Whether a failed query broke the named unique constraint, e.g.
 * `product_slug_unique`. Constraint names are in the `drizzle/` migrations.
 */
export function isUniqueViolation(
  error: unknown,
  constraintName: string,
): boolean {
  // Drizzle wraps the driver error in `cause`.
  for (let e = error; e instanceof Error; e = e.cause) {
    if ("code" in e && e.code === UNIQUE_VIOLATION) {
      return "constraint" in e && e.constraint === constraintName;
    }
  }
  return false;
}
