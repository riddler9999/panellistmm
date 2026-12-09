import { cookies } from "next/headers";
import { httpsOrigin, pocketHrCookie, pocketHrPrincipal, pocketHrSettings } from "@/lib/knowledge/pocket-hr";
import { dashboardAccounts, dashboardCookie } from "./accounts";

export function dashboardStorage() {
  const origin = httpsOrigin(process.env.SUPABASE_URL);
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!origin || !serviceKey) return null;
  return { origin, serviceKey, publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY };
}

export async function dashboardAccess(superadminRequired = false): Promise<
  { status: 200; superadmin: boolean; origin: string; key: string; requestOrigin: string } |
  { status: 401 | 403 | 503 }
> {
  const settings = pocketHrSettings();
  if (!settings) return { status: 503 };
  const jar = await cookies();
  const token = jar.get(dashboardCookie)?.value;
  const pocketToken = jar.get(pocketHrCookie)?.value;
  if (!token && !pocketToken) return { status: 401 };
  const storage = dashboardStorage();
  if (!storage) return { status: 503 };
  const accounts = dashboardAccounts(storage);
  const access = { status: 200, origin: storage.origin, key: storage.serviceKey, requestOrigin: settings.dashboard } as const;
  if (token) {
    const status = await accounts.verify(token);
    if (status !== 200) return { status };
    return superadminRequired ? { status: 403 } : { ...access, superadmin: false };
  }
  const principal = await pocketHrPrincipal(settings.origin, pocketToken ?? "");
  if (principal.status !== 200) return { status: principal.status };
  const superadmin = await accounts.ownsSuperadmin(process.env.DASHBOARD_SUPERADMIN_ACCOUNT_ID, principal.email);
  if (superadminRequired && !superadmin) return { status: 403 };
  return { ...access, superadmin };
}
