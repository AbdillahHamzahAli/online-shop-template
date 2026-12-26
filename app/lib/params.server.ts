import { data } from "react-router";
import { z } from "zod";

const uuid = z.guid();

/** Return a route parameter that must be a UUID, or throw a 404 response. */
export function requireUuid(value: string | undefined): string {
  const result = uuid.safeParse(value);
  if (!result.success) {
    throw data(null, { status: 404, statusText: "Not Found" });
  }
  return result.data;
}
