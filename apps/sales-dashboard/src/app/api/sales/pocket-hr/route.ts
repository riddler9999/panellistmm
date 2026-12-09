import { NextResponse, type NextRequest } from "next/server";
import { pocketHrAdmin, pocketHrCookie, pocketHrRequest, pocketHrSettings, validSession } from "@/lib/knowledge/pocket-hr";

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
  if (data?.get("action") === "sign-out") {
    const token = request.cookies.get(pocketHrCookie)?.value;
    if (token && validSession.test(token)) {
      await pocketHrRequest(settings.origin, "session", {
        method: "POST",
        headers: { cookie: pocketHrCookie + "=" + token, origin: settings.origin },
      }).catch(() => null);
    }
    const response = go("/sales/sign-in");
    response.cookies.delete(pocketHrCookie);
    return response;
  }

  const passcode = data?.get("passcode");
  if (data?.get("action") !== "sign-in" || typeof passcode !== "string" || !/^\d{4}$/.test(passcode)) {
    return error("credentials");
  }

  try {
    const upstream = await pocketHrRequest(settings.origin, "login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    if (upstream.status === 401 || upstream.status === 429) return error("credentials");
    if (!upstream.ok) return error("unavailable");
    const token = upstream.headers.getSetCookie()
      .find(cookie => cookie.startsWith(pocketHrCookie + "="))?.split(";")[0].slice(pocketHrCookie.length + 1);
    if (!token || !validSession.test(token)) return error("unavailable");

    const status = await pocketHrAdmin(settings.origin, token);
    if (status !== 200) return error(status === 401 || status === 403 ? "admin" : "unavailable");
    const response = go("/sales/knowledge");
    response.cookies.set(pocketHrCookie, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    return response;
  } catch {
    return error("unavailable");
  }
}
