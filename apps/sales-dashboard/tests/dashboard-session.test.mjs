import assert from "node:assert/strict";
import { test } from "node:test";
import { accessNeedsRefresh, readRefreshSession, sealRefreshSession, sessionLifetimeMs } from "../src/lib/dashboard/session.ts";

const secret = "server-only-secret";
const now = Date.UTC(2026, 11, 11, 12);

test("Signed refresh session lasts exactly seven days and rejects tampering", () => {
  const value = sealRefreshSession("refresh-token-123", secret, now);
  assert.deepEqual(readRefreshSession(value, secret, now), {
    refreshToken: "refresh-token-123", expiresAt: now + 7 * 24 * 60 * 60 * 1000,
  });
  assert.equal(sessionLifetimeMs, 7 * 24 * 60 * 60 * 1000);
  assert.equal(readRefreshSession(value, secret, now + sessionLifetimeMs), null);
  const parts = value.split(".");
  parts[2] = Buffer.from("forged-token-123").toString("base64url");
  assert.equal(readRefreshSession(parts.join("."), secret, now), null);
  assert.equal(readRefreshSession(value, "different-secret", now), null);
  const rotated = sealRefreshSession("refresh-token-456", secret, now + 60 * 60 * 1000, now + sessionLifetimeMs);
  assert.deepEqual(readRefreshSession(rotated, secret, now + 60 * 60 * 1000), {
    refreshToken: "refresh-token-456", expiresAt: now + sessionLifetimeMs,
  });
});

test("Access token refresh starts before expiry", () => {
  const token = (expiresAt) => `header.${Buffer.from(JSON.stringify({ exp: Math.floor(expiresAt / 1000) })).toString("base64url")}.signature`;
  assert.equal(accessNeedsRefresh(token(now + 10 * 60 * 1000), now), false);
  assert.equal(accessNeedsRefresh(token(now + 30 * 1000), now), true);
  assert.equal(accessNeedsRefresh(undefined, now), true);
  assert.equal(accessNeedsRefresh("invalid", now), true);
});
