import { AppSidebar } from "@/components/app-sidebar";
import { Badge } from "@/components/ui/badge";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { liveKnowledgeMode } from "@/lib/knowledge/pocket-hr";
import { previewKey } from "@/lib/sales/session";

// Keep authenticated reads close to the Panellist Supabase project in Sydney.
export const preferredRegion = "syd1";

export default function SalesLayout({ children }: { children: React.ReactNode }) {
  const liveSales = liveKnowledgeMode();
  return (
    <TooltipProvider delayDuration={0}>
      <SidebarProvider defaultOpen>
        <AppSidebar sales liveSales={liveSales} />
        <SidebarInset className="min-w-0 bg-muted/30">
          <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b bg-background px-4">
            <SidebarTrigger />
            <span className="text-sm font-medium">{liveSales ? "Panellist workspace" : "Sales workspace"}</span>
            {previewKey() && <Badge className="ml-auto" variant="outline">Test data</Badge>}
          </header>
          <div className="mx-auto w-full min-w-0 max-w-6xl space-y-4 px-4 py-5 sm:px-6">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
