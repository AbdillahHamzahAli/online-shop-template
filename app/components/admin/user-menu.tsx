import { ChevronsUpDownIcon, LogOutIcon } from "lucide-react";
import { useNavigate } from "react-router";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "~/components/ui/sidebar";
import { toast } from "~/components/ui/toast";
import { authClient } from "~/lib/auth/auth-client";

type UserMenuProps = { name: string; email: string };

export function UserMenu({ name, email }: UserMenuProps) {
  const navigate = useNavigate();

  async function signOut() {
    const result = await authClient.signOut().catch(() => null);
    if (result?.data) {
      await navigate("/admin/login");
    } else {
      toast.add({ title: "Could not sign out. Try again.", type: "error" });
    }
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
            <span className="grid min-w-0 flex-1 leading-tight">
              <span className="truncate font-medium">{name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {email}
              </span>
            </span>
            <ChevronsUpDownIcon aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top">
            <DropdownMenuItem onClick={signOut} className="max-md:h-11">
              <LogOutIcon aria-hidden="true" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
