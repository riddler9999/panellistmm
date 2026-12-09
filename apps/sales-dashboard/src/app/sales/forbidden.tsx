import { liveKnowledgeMode } from "@/lib/knowledge/pocket-hr";
import { Button } from "@/components/ui/button";

export default function SalesForbidden() {
  const live = liveKnowledgeMode();
  return <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 p-6">
    <h1 className="text-2xl font-semibold">{live ? "Admin access required" : "Sales access required"}</h1>
    <p className="text-muted-foreground">{live ? "Use a Pocket HR Admin account to manage the Knowledge Base." : "This preview account does not have access to the sales workspace."}</p>
    <form action={live ? "/api/sales/pocket-hr" : "/api/sales/sign-out"} method="post">
      {live && <input type="hidden" name="action" value="sign-out" />}
      <Button>Sign out</Button>
    </form>
  </main>;
}
