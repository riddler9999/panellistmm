import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pocketHrSettings } from "@/lib/knowledge/pocket-hr";
import { previewKey } from "@/lib/sales/session";

export const dynamic = "force-dynamic";

export default async function SalesSignIn({ searchParams }: { searchParams: Promise<{ error?: string; changed?: string }> }) {
  const enabled = !!previewKey();
  const live = Boolean(pocketHrSettings());
  const { error, changed } = await searchParams;
  const message = error === "credentials" ? "Sign-in failed. Check your email and password."
    : error === "unavailable" ? "Sign-in is temporarily unavailable." : "";
  return (
    <main className="grid min-h-svh place-items-center bg-muted/40 p-5">
      <Card className="w-full max-w-md">
        <CardHeader>
          <p className="mb-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">Panellist</p>
          <CardTitle className="text-2xl">{live ? "Panellist Dashboard" : "Sale Agent Dashboard"}</CardTitle>
          <CardDescription>{enabled ? "Open an isolated session with synthetic orders and payment slips." : live ? "Sign in with your Dashboard Admin email and password." : "Sales sign-in is unavailable."}</CardDescription>
        </CardHeader>
        {live && <CardContent className="space-y-5">
          <form action="/api/sales/pocket-hr" method="post" className="grid gap-3">
            <input name="action" type="hidden" value="dashboard-sign-in" />
            <label className="grid gap-1.5 text-sm font-medium">Email
              <Input name="email" type="email" autoComplete="username" required maxLength={254} />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Password
              <Input name="password" type="password" autoComplete="current-password" required maxLength={128} />
            </label>
            <Button>Sign in</Button>
          </form>
          {changed === "1" && <p className="text-sm text-emerald-700 dark:text-emerald-400" role="status">Password changed. Sign in with your new password.</p>}
          {message && <p className="text-sm text-destructive" role="alert">{message}</p>}
        </CardContent>}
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
