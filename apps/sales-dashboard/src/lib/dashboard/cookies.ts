import type { NextResponse } from "next/server";
import { dashboardCookie } from "./accounts";
import { dashboardRefreshCookie, sealRefreshSession, sessionLifetimeMs } from "./session";

type Tokens = { token: string; refreshToken: string; maxAge: number };
const options = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

export function setDashboardSession(response: NextResponse, tokens: Tokens, secret: string,
  now = Date.now(), expiresAt = now + sessionLifetimeMs) {
  response.cookies.set(dashboardCookie, tokens.token, {
    ...options, expires: new Date(Math.min(now + tokens.maxAge * 1000, expiresAt)),
  });
  response.cookies.set(dashboardRefreshCookie, sealRefreshSession(tokens.refreshToken, secret, now, expiresAt), {
    ...options, expires: new Date(expiresAt),
  });
}

export function clearDashboardSession(response: NextResponse) {
  response.cookies.set(dashboardCookie, "", { ...options, maxAge: 0 });
  response.cookies.set(dashboardRefreshCookie, "", { ...options, maxAge: 0 });
}
