import { data, type MiddlewareFunction, redirect } from "react-router";
import { adminContext, authContext } from "./context.server";

/**
 * Guards every route below the one that uses it, actions included.
 *
 * The route also needs a `loader`. Without one, React Router can navigate in
 * the browser without calling the server, and this never runs.
 */
export const requireAdmin: MiddlewareFunction<Response> = async ({
  request,
  url,
  context,
}) => {
  const session = await context
    .get(authContext)
    .api.getSession({ headers: request.headers });

  if (!session) {
    // `url`, unlike `request.url`, has no `.data` suffix.
    const redirectTo = encodeURIComponent(url.pathname + url.search);
    throw redirect(`/admin/login?redirectTo=${redirectTo}`);
  }
  if (!hasAdminRole(session.user.role)) {
    throw data(null, { status: 403, statusText: "Forbidden" });
  }
  context.set(adminContext, session.user);
};

/** Better Auth stores several roles as one comma-separated string. */
function hasAdminRole(role: string | null | undefined): boolean {
  return role?.split(",").some((r) => r.trim() === "admin") ?? false;
}
