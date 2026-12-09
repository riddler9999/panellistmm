import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { dashboardAccess } from "@/lib/dashboard/access";
import { CreateAdminForm } from "./create-admin-form";

export const dynamic = "force-dynamic";

export default async function AdminAccounts() {
  const access = await dashboardAccess(true);
  if (access.status === 401) redirect("/sales/sign-in");
  if (access.status === 403) forbidden();

  return <>
    <PageHeader title="Admin accounts" description="Give an admin access to this Dashboard.">
      <Button variant="outline" asChild><Link href="/sales/knowledge">Knowledge Base</Link></Button>
    </PageHeader>
    {access.status === 200
      ? <CreateAdminForm />
      : <p role="status">Account management is unavailable.</p>}
  </>;
}
