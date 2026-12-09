import { forbidden, redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { Badge } from "@/components/ui/badge";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { salesSession } from "@/lib/sales/session";

export default async function SalesLayout({ children }: { children: React.ReactNode }) {
  const session = await salesSession();
  if (!session) redirect("/sales/sign-in");
  if (session.role !== "agent") forbidden();

  return (
    <TooltipProvider delayDuration={0}>
      <SidebarProvider defaultOpen>
        <AppSidebar sales />
        <SidebarInset className="min-w-0 bg-muted/30">
          <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b bg-background px-4">
            <SidebarTrigger />
            <span className="text-sm font-medium">Sales workspace</span>
            <Badge className="ml-auto" variant="outline">Test data</Badge>
          </header>
          <div className="mx-auto w-full min-w-0 max-w-6xl space-y-4 px-4 py-5 sm:px-6">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
