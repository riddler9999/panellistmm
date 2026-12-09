import { IconLayoutDashboard, IconMessages, IconReceipt, IconShoppingBag, IconUserCheck } from "@tabler/icons-react";

import type { NavGroup } from "@/config/nav";
export const salesNav: NavGroup[] = [{ label: "Sales workspace", items: [
  { title: "Overview", url: "/sales", icon: IconLayoutDashboard },
  { title: "Chat", url: "/sales/chat", icon: IconMessages },
  { title: "Orders", url: "/sales/orders", icon: IconShoppingBag },
  { title: "Payments", url: "/sales/payments", icon: IconReceipt },
  { title: "Account Activation", url: "/sales/activation", icon: IconUserCheck },
] }];
