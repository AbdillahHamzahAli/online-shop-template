import { type Column, ilike, type SQL } from "drizzle-orm";

/** Whether a column contains the text as typed, ignoring case. */
export function contains(column: Column, text: string): SQL {
  // Backslash is the default escape character of LIKE.
  return ilike(column, `%${text.replace(/[\\%_]/g, "\\$&")}%`);
}
