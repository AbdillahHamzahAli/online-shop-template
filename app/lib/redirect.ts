const DEFAULT_PATH = "/admin";
const BASE = "http://same-site.invalid";

/**
 * Where to go after signing in. Anything but a same-site admin page becomes
 * `/admin`, so a crafted link cannot send an admin to another site.
 */
export function safeAdminRedirect(target: string | null): string {
  // Parse it as a browser would, which resolves `..`, `\` and stray tabs.
  const url = URL.parse(target ?? "", BASE);
  if (!url || url.origin !== BASE) return DEFAULT_PATH;

  const { pathname } = url;
  const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const isLogin = /^\/admin\/login\/?$/i.test(pathname);
  return isAdminPage && !isLogin
    ? pathname + url.search + url.hash
    : DEFAULT_PATH;
}
