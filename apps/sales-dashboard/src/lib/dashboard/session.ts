import { createHmac, timingSafeEqual } from "node:crypto";

export const dashboardRefreshCookie = "__Host-panellist-dashboard-refresh";
export const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const refreshWindowMs = 60 * 1000;

function validRefreshToken(token: unknown): token is string {
  return typeof token === "string" && token.length >= 8 && token.length <= 2048 && !/[\x00-\x1f\x7f]/.test(token);
}

function signature(payload: string, secret: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function sealRefreshSession(refreshToken: string, secret: string, now = Date.now(), expiresAt = now + sessionLifetimeMs) {
  if (!validRefreshToken(refreshToken) || !secret || expiresAt <= now || expiresAt > now + sessionLifetimeMs) {
    throw new Error("dashboard_session_unavailable");
  }
  const payload = `v1.${expiresAt}.${Buffer.from(refreshToken).toString("base64url")}`;
  return `${payload}.${signature(payload, secret)}`;
}

export function readRefreshSession(value: string | undefined, secret: string, now = Date.now()) {
  if (!value || !secret || value.length > 3000) return null;
  const parts = value.split(".");
  if (parts.length !== 4 || parts[0] !== "v1" || !/^\d{13}$/.test(parts[1])) return null;
  const expiresAt = Number(parts[1]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now) return null;
  const payload = parts.slice(0, 3).join(".");
  const expected = Buffer.from(signature(payload, secret));
  const provided = Buffer.from(parts[3]);
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return null;
  try {
    const refreshToken = Buffer.from(parts[2], "base64url").toString("utf8");
    return validRefreshToken(refreshToken) ? { refreshToken, expiresAt } : null;
  } catch {
    return null;
  }
}

// This only schedules a refresh. Dashboard access still verifies the token with Supabase.
export function accessNeedsRefresh(token: string | undefined, now = Date.now()) {
  if (!token || token.length > 3800) return true;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return !Number.isSafeInteger(payload.exp) || payload.exp * 1000 <= now + refreshWindowMs;
  } catch {
    return true;
  }
}
