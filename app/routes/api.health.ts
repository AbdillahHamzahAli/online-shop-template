import { sql } from "drizzle-orm";
import { dbContext } from "~/lib/server/context.server";
import { logError } from "~/lib/server/log.server";
import type { Route } from "./+types/api.health";

export async function loader({ context }: Route.LoaderArgs) {
  try {
    await context.get(dbContext).execute(sql`select 1`);
    return Response.json({ database: "ok" });
  } catch (error) {
    logError("The database health check failed", {}, error);
    return Response.json({ database: "error" }, { status: 503 });
  }
}
