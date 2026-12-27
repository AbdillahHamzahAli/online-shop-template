import { authContext } from "~/lib/server/context.server";
import type { Route } from "./+types/api.auth.$";

export function loader({ request, context }: Route.LoaderArgs) {
  return context.get(authContext).handler(request);
}

export function action({ request, context }: Route.ActionArgs) {
  return context.get(authContext).handler(request);
}
