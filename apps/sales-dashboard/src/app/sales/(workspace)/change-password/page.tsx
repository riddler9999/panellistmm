import { forbidden, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { dashboardAccess } from "@/lib/dashboard/access";

export const dynamic = "force-dynamic";

export default async function ChangePasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const access = await dashboardAccess();
  if (access.status === 401) redirect("/sales/sign-in");
  if (access.status === 403) forbidden();
  const { error } = await searchParams;
  const message = error === "credentials" ? "Current password is incorrect or your session has expired. Sign in again if needed."
    : error === "mismatch" ? "New passwords do not match."
    : error === "invalid" ? "Choose a different password of at least 8 characters that meets the password policy."
    : error === "rate" ? "Too many attempts. Try again later."
    : error === "unavailable" ? "Password change is temporarily unavailable." : "";

  return <>
    <PageHeader title="Change password" description="Update your own Dashboard password." />
    <Card className="max-w-lg">
      <CardContent>
        {access.status === 200 ? <form action="/api/sales/pocket-hr" method="post" className="grid gap-4">
          <input type="hidden" name="action" value="change-password" />
          <label className="grid gap-1.5 text-sm font-medium">Current password
            <Input name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">New password
            <Input name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">Confirm new password
            <Input name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} />
          </label>
          <p className="text-xs text-muted-foreground">Use at least 8 characters. Sign in again after changing your password.</p>
          {message && <p className="text-sm text-destructive" role="alert">{message}</p>}
          <Button>Change password</Button>
        </form> : <p role="status">Account management is unavailable.</p>}
      </CardContent>
    </Card>
  </>;
}
