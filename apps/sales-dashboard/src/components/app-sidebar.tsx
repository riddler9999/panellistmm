"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { IconChevronRight } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { navGroups, type NavItem } from "@/config/nav";
import { salesNav } from "@/config/sales-nav";
import { TeamSwitcher } from "@/components/team-switcher";
import { NavUser } from "@/components/nav-user";
import { useThemeConfig } from "@/components/theme-customizer";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

export function AppSidebar({ sales = false, liveSales = false }: { sales?: boolean; liveSales?: boolean }) {
  const pathname = usePathname();
  const { config } = useThemeConfig();

  const groups = sales
    ? liveSales ? salesNav : salesNav.map(group => ({
      ...group, items: group.items.filter(item => item.url !== "/sales/admin-accounts"),
    }))
    : navGroups;

  return (
    <Sidebar
      collapsible={config.sidebarCollapsible}
      variant={config.sidebarVariant}
    >
      <SidebarHeader>
        {sales ? (
          <Link href="/sales" className="flex items-center gap-3 rounded-lg p-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-800 font-semibold text-white">P</span>
            <span className="group-data-[collapsible=icon]:hidden">
              <span className="block text-sm font-semibold">Panellist</span>
              <span className="block text-xs text-muted-foreground">{liveSales ? "Dashboard" : "Sale Agent"}</span>
            </span>
          </Link>
        ) : <TeamSwitcher />}
      </SidebarHeader>

      <SidebarContent className="overscroll-contain">
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => (
                <NavEntry key={item.title} item={item} pathname={pathname} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        {sales && liveSales && <Link href="/sales/change-password" className="group-data-[collapsible=icon]:hidden rounded-md p-2 text-sm hover:bg-sidebar-accent">Change password</Link>}
        {sales ? (
          <form method="post" action={liveSales ? "/api/sales/pocket-hr" : "/api/sales/sign-out"} className="group-data-[collapsible=icon]:hidden">
            {liveSales && <input type="hidden" name="action" value="sign-out" />}
            <button className="w-full rounded-md p-2 text-left text-sm hover:bg-sidebar-accent">Sign out</button>
          </form>
        ) : <NavUser />}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function badgeClass(badge: string) {
  return /^\d+$/.test(badge)
    ? "bg-sidebar-accent text-sidebar-accent-foreground"
    : "bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground";
}

function NavEntry({ item, pathname }: { item: NavItem; pathname: string }) {
  const { setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);

  // Collapsible parent with children.
  if (item.items?.length) {
    const childActive = item.items.some((c) => pathname === c.url);
    return (
      <Collapsible
        asChild
        defaultOpen={childActive}
        className="group/collapsible"
      >
        <SidebarMenuItem>
          <CollapsibleTrigger asChild>
            <SidebarMenuButton tooltip={item.title} isActive={childActive}>
              {item.icon && <item.icon className="size-4" />}
              <span>{item.title}</span>
              {item.badge && (
                <SidebarMenuBadge
                  className={cn(
                    "group-data-[state=open]/collapsible:hidden",
                    badgeClass(item.badge)
                  )}
                >
                  {item.badge}
                </SidebarMenuBadge>
              )}
              <IconChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
            </SidebarMenuButton>
          </CollapsibleTrigger>
          <CollapsibleContent className="overflow-hidden [--tw-animation-duration:260ms] data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
            <SidebarMenuSub>
              {item.items.map((sub) => (
                <SidebarMenuSubItem key={sub.title}>
                  <SidebarMenuSubButton asChild isActive={pathname === sub.url}>
                    <Link href={sub.url} onClick={closeMobile}>
                      {sub.title}
                    </Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              ))}
            </SidebarMenuSub>
          </CollapsibleContent>
        </SidebarMenuItem>
      </Collapsible>
    );
  }

  // Flat link item.
  const active =
    pathname === item.url ||
    (item.url !== "/dashboard" && item.url !== "/sales" && !!item.url && pathname.startsWith(item.url + "/"));
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
        <Link href={item.url ?? "#"} prefetch={item.url?.startsWith("/sales") ? true : undefined} onClick={closeMobile}>
          {item.icon && <item.icon className="size-4" />}
          <span>{item.title}</span>
          {item.url?.startsWith("/sales") && <NavPending />}
        </Link>
      </SidebarMenuButton>
      {item.badge && (
        <SidebarMenuBadge className={badgeClass(item.badge)}>
          {item.badge}
        </SidebarMenuBadge>
      )}
    </SidebarMenuItem>
  );
}

function NavPending() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="ml-auto size-3 animate-spin rounded-full border-2 border-current border-r-transparent" /> : null;
}
