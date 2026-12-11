import { NextResponse, type NextRequest } from "next/server";
import { pocketHrCookie, pocketHrSettings } from "@/lib/knowledge/pocket-hr";

import { dashboardStorage } from "@/lib/dashboard/access";
import { dashboardAccounts, dashboardCookie, validEmail } from "@/lib/dashboard/accounts";
import { clearDashboardSession, setDashboardSession } from "@/lib/dashboard/cookies";
import { dashboardRefreshCookie, readRefreshSession } from "@/lib/dashboard/session";

function go(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path, "Cache-Control": "private, no-store" } });
}

function error(code: string) {
  return go("/sales/sign-in?error=" + code);
}

export async function POST(request: NextRequest) {
  const settings = pocketHrSettings();
  if (!settings || request.headers.get("origin") !== settings.dashboard) {
    return new NextResponse(null, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const data = await request.formData().catch(() => null);
  const action = data?.get("action");
  if (action === "sign-out") {
    const storage = dashboardStorage();
    let dashboardToken = request.cookies.get(dashboardCookie)?.value;
    if (storage) {
      const accounts = dashboardAccounts(storage);
      const saved = readRefreshSession(request.cookies.get(dashboardRefreshCookie)?.value, storage.serviceKey);
      if (saved) {
        const refreshed = await accounts.refresh(saved.refreshToken);
        if (refreshed.status === 200) dashboardToken = refreshed.token;
      }
      if (dashboardToken) await accounts.signOut(dashboardToken);
    }
    const response = go("/sales/sign-in");
    response.cookies.delete(pocketHrCookie);
    clearDashboardSession(response);
    return response;
  }

  if (action === "dashboard-sign-in") {
    const emailInput = data?.get("email");
    const password = data?.get("password");
    const email = typeof emailInput === "string" ? emailInput.trim().toLowerCase() : "";
    if (!validEmail(email) || typeof password !== "string" || !password || password.length > 128) return error("credentials");
    const storage = dashboardStorage();
    if (!storage) return error("unavailable");
    const session = await dashboardAccounts(storage).signIn(email, password);
    if (session.status !== 200) return error(session.status === 503 ? "unavailable" : "credentials");
    const response = go("/sales");
    response.cookies.delete(pocketHrCookie);
    setDashboardSession(response, session, storage.serviceKey);
    return response;
  }

  return error("credentials");
}
