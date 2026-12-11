import { NextResponse, type NextRequest } from "next/server";
import { liveKnowledgeMode } from "@/lib/knowledge/pocket-hr";
import { dashboardStorage } from "@/lib/dashboard/access";
import { dashboardAccounts, dashboardCookie } from "@/lib/dashboard/accounts";
import { clearDashboardSession, setDashboardSession } from "@/lib/dashboard/cookies";
import { accessNeedsRefresh, dashboardRefreshCookie, readRefreshSession, sealRefreshSession } from "@/lib/dashboard/session";

const dashboardPaths = new Set([
  "/sales", "/sales/chat", "/sales/orders", "/sales/payments", "/sales/services", "/sales/activation",
  "/sales/knowledge", "/sales/sign-in", "/sales/admin-accounts",
  "/api/sales/knowledge", "/api/sales/pocket-hr", "/api/sales/admin-accounts",
]);

async function continueDashboardSession(request: NextRequest) {
  const storage = dashboardStorage();
  if (!storage) return NextResponse.next();
  const raw = request.cookies.get(dashboardRefreshCookie)?.value;
  if (!raw) return NextResponse.next();

  const now = Date.now();
  const saved = readRefreshSession(raw, storage.serviceKey, now);
  if (!saved) {
    request.cookies.delete(dashboardCookie);
    request.cookies.delete(dashboardRefreshCookie);
    const headers = new Headers(request.headers);
    headers.set("cookie", request.cookies.toString());
    const response = NextResponse.next({ request: { headers } });
    clearDashboardSession(response);
    return response;
  }
  if (!accessNeedsRefresh(request.cookies.get(dashboardCookie)?.value, now)) return NextResponse.next();

  const refreshed = await dashboardAccounts(storage).refresh(saved.refreshToken);
  if (refreshed.status === 503) {
    return new NextResponse("Dashboard session is temporarily unavailable. Please retry.", {
      status: 503, headers: { "Cache-Control": "private, no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  if (refreshed.status !== 200) {
    request.cookies.delete(dashboardCookie);
    request.cookies.delete(dashboardRefreshCookie);
    const headers = new Headers(request.headers);
    headers.set("cookie", request.cookies.toString());
    const response = NextResponse.next({ request: { headers } });
    clearDashboardSession(response);
    return response;
  }

  const rotated = sealRefreshSession(refreshed.refreshToken, storage.serviceKey, now, saved.expiresAt);
  request.cookies.set(dashboardCookie, refreshed.token);
  request.cookies.set(dashboardRefreshCookie, rotated);
  const headers = new Headers(request.headers);
  headers.set("cookie", request.cookies.toString());
  const response = NextResponse.next({ request: { headers } });
  setDashboardSession(response, refreshed, storage.serviceKey, now, saved.expiresAt);
  return response;
}

export async function proxy(request: NextRequest) {
  if (!liveKnowledgeMode()) return NextResponse.next();
  const path = request.nextUrl.pathname;
  const allowed = dashboardPaths.has(path) ||
    /^\/api\/sales\/live\/service\/[A-Za-z0-9_.-]{1,120}$/.test(path) ||
    /^\/api\/sales\/live\/(?:operation\/(?:pause|resume|reply|approve|reject|done)\/|slip\/)[A-Za-z0-9-]{1,36}$/.test(path) ||
    /^\/sales\/(?:chat|orders|payments|activation)\/[A-Za-z0-9-]{1,36}$/.test(path);
  if (allowed) return path === "/sales/sign-in" || path === "/api/sales/pocket-hr"
    ? NextResponse.next() : continueDashboardSession(request);
  if (request.nextUrl.pathname.startsWith("/api/")) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(new URL("/sales", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
