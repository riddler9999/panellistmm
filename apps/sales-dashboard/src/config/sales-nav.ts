import { IconBook, IconLayoutDashboard, IconMessages, IconListDetails, IconShoppingBag, IconUserCheck, IconUsers } from "@tabler/icons-react";

import type { NavGroup } from "@/config/nav";
export const salesNav: NavGroup[] = [{ label: "Sales workspace", items: [
  { title: "Overview", url: "/sales", icon: IconLayoutDashboard },
  { title: "Chat", url: "/sales/chat", icon: IconMessages },
  { title: "Orders", url: "/sales/orders", icon: IconShoppingBag },
  { title: "Services", url: "/sales/services", icon: IconListDetails },
  { title: "Account Activation", url: "/sales/activation", icon: IconUserCheck },
  { title: "Knowledge Base", url: "/sales/knowledge", icon: IconBook },
  { title: "Admin Accounts", url: "/sales/admin-accounts", icon: IconUsers },
] }];
