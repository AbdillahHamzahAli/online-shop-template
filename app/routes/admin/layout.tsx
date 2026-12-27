import {
  LayoutDashboardIcon,
  PackageIcon,
  ShoppingBagIcon,
  StoreIcon,
  TagsIcon,
  TicketPercentIcon,
} from "lucide-react";
import {
  isRouteErrorResponse,
  Link,
  NavLink,
  Outlet,
  useMatch,
} from "react-router";
import { ErrorCode } from "~/components/error-code";
import { UserMenu } from "~/components/admin/user-menu";
import { buttonVariants } from "~/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "~/components/ui/sidebar";
import { Toaster } from "~/components/ui/toast";
import { requireAdmin } from "~/lib/auth/admin-auth.server";
import { adminContext } from "~/lib/server/context.server";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/layout";

export const middleware: Route.MiddlewareFunction[] = [requireAdmin];

// Keep this loader: it makes client navigations call the server, which is what
// runs the guard above.
export function loader({ context }: Route.LoaderArgs) {
  const { name, email } = context.get(adminContext);
  return { name, email };
}

export function meta({ error }: Route.MetaArgs) {
  return [{ title: error ? `${describeError(error).title} | Admin` : "Admin" }];
}

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  return (
    <AdminShell admin={loaderData}>
      <Outlet />
    </AdminShell>
  );
}

export function ErrorBoundary({ loaderData, error }: Route.ErrorBoundaryProps) {
  // There is no loader data when the guard refused the request.
  return loaderData ? (
    <AdminShell admin={loaderData}>
      <AdminError error={error} />
    </AdminShell>
  ) : (
    <main className="p-4 md:p-6">
      <AdminError error={error} />
    </main>
  );
}

type AdminShellProps = {
  admin: { name: string; email: string };
  children: React.ReactNode;
};

function AdminShell({ admin, children }: AdminShellProps) {
  return (
    <Toaster>
      <SidebarProvider>
        <Sidebar>
          <SidebarHeader>
            <div className="flex items-center gap-2 px-2 py-1.5 font-semibold">
              <StoreIcon className="size-4" aria-hidden="true" />
              Toko Online
            </div>
          </SidebarHeader>
          <SidebarContent>
            <AdminNav />
          </SidebarContent>
          <SidebarFooter>
            <UserMenu name={admin.name} email={admin.email} />
          </SidebarFooter>
        </Sidebar>
        <SidebarInset className="min-w-0">
          <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b bg-background px-4 md:hidden">
            <SidebarTrigger size="icon-lg" className="-ml-3 size-11" />
            <span className="font-semibold">Toko Online</span>
          </header>
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </Toaster>
  );
}

const navItems = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboardIcon },
  { to: "/admin/orders", label: "Orders", icon: ShoppingBagIcon },
  { to: "/admin/vouchers", label: "Vouchers", icon: TicketPercentIcon },
  { to: "/admin/categories", label: "Categories", icon: TagsIcon },
  { to: "/admin/products", label: "Products", icon: PackageIcon },
];

function AdminNav() {
  return (
    <nav aria-label="Admin">
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            {navItems.map((item) => (
              <AdminNavItem key={item.to} {...item} />
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </nav>
  );
}

function AdminNavItem({ to, label, icon: Icon }: (typeof navItems)[number]) {
  const { setOpenMobile } = useSidebar();
  const end = to === "/admin";
  const isActive = useMatch({ path: to, end }) !== null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isActive}
        className="max-md:h-11"
        onClick={() => setOpenMobile(false)}
        render={<NavLink to={to} end={end} />}
      >
        <Icon aria-hidden="true" />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function AdminError({ error }: { error: unknown }) {
  const { title, description, link } = describeError(error);
  return (
    <div className="flex flex-col items-start gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
        <ErrorCode error={error} />
      </div>
      <Link
        to={link.to}
        className={cn(buttonVariants({ variant: "outline" }))}
      >
        {link.label}
      </Link>
    </div>
  );
}

function describeError(error: unknown) {
  const dashboard = { to: "/admin", label: "Go to dashboard" };
  if (isRouteErrorResponse(error) && error.status === 403) {
    return {
      title: "No access",
      description: "This account is not an admin.",
      link: { to: "/admin/login", label: "Go to sign in" },
    };
  }
  if (isRouteErrorResponse(error) && error.status === 404) {
    return {
      title: "Page not found",
      description: "It may have been moved or deleted.",
      link: dashboard,
    };
  }
  return {
    title: "Something went wrong",
    description:
      import.meta.env.DEV && error instanceof Error
        ? error.message
        : "Reload the page to try again.",
    link: dashboard,
  };
}
