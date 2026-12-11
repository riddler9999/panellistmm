import { cookies } from "next/headers";
import { httpsOrigin, pocketHrSettings } from "@/lib/knowledge/pocket-hr";
import { dashboardAccounts, dashboardCookie } from "./accounts";

export function dashboardStorage() {
  const origin = httpsOrigin(process.env.SUPABASE_URL);
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!origin || !serviceKey) return null;
  return {
    origin, serviceKey, publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    superadminEmail: process.env.DASHBOARD_SUPERADMIN_EMAIL?.trim().toLowerCase(),
  };
}

export async function dashboardAccess(superadminRequired = false): Promise<
  { status: 200; superadmin: boolean; origin: string; key: string; requestOrigin: string } |
  { status: 401 | 403 | 503 }
> {
  const settings = pocketHrSettings();
  if (!settings) return { status: 503 };
  const jar = await cookies();
  const token = jar.get(dashboardCookie)?.value;
  if (!token) return { status: 401 };
  const storage = dashboardStorage();
  if (!storage) return { status: 503 };
  const accounts = dashboardAccounts(storage);
  const access = { status: 200, origin: storage.origin, key: storage.serviceKey, requestOrigin: settings.dashboard } as const;
  const session = await accounts.verify(token);
  if (session.status !== 200) return session;
  if (superadminRequired && !session.superadmin) return { status: 403 };
  return { ...access, superadmin: session.superadmin };
}
