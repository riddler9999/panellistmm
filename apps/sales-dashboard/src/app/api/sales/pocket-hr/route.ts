import { NextResponse, type NextRequest } from "next/server";
import { pocketHrCookie, pocketHrSettings } from "@/lib/knowledge/pocket-hr";

import { dashboardStorage } from "@/lib/dashboard/access";
import { dashboardAccounts, dashboardCookie, validEmail } from "@/lib/dashboard/accounts";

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
    const dashboardToken = request.cookies.get(dashboardCookie)?.value;
    if (storage && dashboardToken) await dashboardAccounts(storage).signOut(dashboardToken);
    const response = go("/sales/sign-in");
    response.cookies.delete(pocketHrCookie);
    response.cookies.set(dashboardCookie, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
    return response;
  }

  if (action === "change-password") {
    const storage = dashboardStorage();
    const token = request.cookies.get(dashboardCookie)?.value;
    if (!token) return go("/sales/sign-in");
    if (!storage) return go("/sales/change-password?error=unavailable");
    const current = data?.get("currentPassword");
    const next = data?.get("newPassword");
    const confirmation = data?.get("confirmPassword");
    if (typeof next !== "string" || next !== confirmation) return go("/sales/change-password?error=mismatch");
    const accounts = dashboardAccounts(storage);
    const status = await accounts.changePassword(token, current, next);
    if (status !== 200) {
      const code = status === 401 || status === 403 ? "credentials" : status === 422 ? "invalid" : status === 429 ? "rate" : "unavailable";
      return go("/sales/change-password?error=" + code);
    }
    await accounts.signOut(token);
    const response = go("/sales/sign-in?changed=1");
    response.cookies.set(dashboardCookie, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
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
    response.cookies.set(dashboardCookie, session.token, {
      httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: session.maxAge,
    });
    return response;
  }

  return error("credentials");
}
