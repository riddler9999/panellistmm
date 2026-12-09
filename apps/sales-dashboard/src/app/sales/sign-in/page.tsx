import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { previewKey } from "@/lib/sales/session";

export const dynamic = "force-dynamic";

export default function SalesSignIn() {
  const enabled = !!previewKey();
  return (
    <main className="grid min-h-svh place-items-center bg-muted/40 p-5">
      <Card className="w-full max-w-md">
        <CardHeader>
          <p className="mb-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">Panellist</p>
          <CardTitle className="text-2xl">Sale Agent Dashboard</CardTitle>
          <CardDescription>{enabled ? "Open an isolated session with synthetic orders and payment slips." : "Sales sign-in is unavailable."}</CardDescription>
        </CardHeader>
        {enabled && (
          <CardContent>
            <form action="/api/sales/sign-in" method="post" className="grid gap-2">
              <Button name="role" value="agent" className="bg-emerald-800 text-white hover:bg-emerald-900">Enter test workspace</Button>
              <Button name="role" value="viewer" variant="outline">Test restricted access</Button>
            </form>
          </CardContent>
        )}
      </Card>
    </main>
  );
}
