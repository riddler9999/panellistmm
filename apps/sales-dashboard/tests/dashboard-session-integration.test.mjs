import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as createHttpsServer } from "node:https";
import { createServer as createTcpServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { readRefreshSession } from "../src/lib/dashboard/session.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const secret = "synthetic-dashboard-service-secret";
const owner = "owner@example.test";
const refreshCookie = "__Host-panellist-dashboard-refresh";
const accessCookie = "__Host-panellist-dashboard";

function port() {
  return new Promise(resolve => {
    const server = createTcpServer();
    server.listen(0, "127.0.0.1", () => {
      const value = server.address().port;
      server.close(() => resolve(value));
    });
  });
}

function cookies(response) {
  return Object.fromEntries(response.headers.getSetCookie().map(value => {
    const [name, ...rest] = value.split(";")[0].split("=");
    return [name, decodeURIComponent(rest.join("="))];
  }));
}

function jwt() {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  return `header.${payload}.signature`;
}

test("Dashboard login survives access expiry for seven days and sign-out clears both cookies", { timeout: 40000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "panellist-session-"));
  let upstream;
  let app;
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "key.pem"),
      "-out", join(dir, "cert.pem"), "-subj", "/CN=127.0.0.1", "-days", "1"], { stdio: "ignore" });
    const calls = { refresh: 0, logout: 0 };
    let failRefresh = false;
    upstream = createHttpsServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, async (req, res) => {
      const path = new URL(req.url, "https://127.0.0.1");
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
      if (path.pathname === "/auth/v1/token") {
        if (path.searchParams.get("grant_type") === "refresh_token") {
          assert.match(body.refresh_token, /^refresh-/);
          if (failRefresh) {
            res.writeHead(500);
            res.end();
            return;
          }
          calls.refresh++;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ user: { email: owner, app_metadata: { panellist_dashboard_role: "superadmin" } },
          access_token: jwt(), refresh_token: `refresh-${calls.refresh}-${"x".repeat(12)}`, expires_in: 3600 }));
      } else if (path.pathname === "/auth/v1/user") {
        assert.match(req.headers.authorization ?? "", /^Bearer header\./);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ email: owner, app_metadata: { panellist_dashboard_role: "superadmin" } }));
      } else if (path.pathname === "/auth/v1/logout") {
        calls.logout++;
        res.writeHead(204);
        res.end();
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise(resolve => upstream.listen(0, "127.0.0.1", resolve));
    const upstreamPort = upstream.address().port;
    const appPort = await port();
    app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)], {
      cwd: root,
      env: { ...process.env, NODE_TLS_REJECT_UNAUTHORIZED: "0", HR_KB_MODE: "supabase",
        HR_KB_POCKET_HR_ORIGIN: "https://pocket-hr.example.test", HR_KB_DASHBOARD_ORIGIN: "https://dashboard.example.test",
        SUPABASE_URL: `https://127.0.0.1:${upstreamPort}`, SUPABASE_SERVICE_ROLE_KEY: secret,
        SUPABASE_PUBLISHABLE_KEY: "synthetic-public-key", DASHBOARD_SUPERADMIN_EMAIL: owner },
      stdio: "ignore",
    });
    const base = `http://127.0.0.1:${appPort}`;
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        ready = (await fetch(base + "/sales/sign-in")).status === 200;
        if (ready) break;
      } catch { /* Wait for Next.js to start. */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(ready, true, "Next.js test server did not start");

    const login = await fetch(base + "/api/sales/pocket-hr", { method: "POST", redirect: "manual",
      headers: { Origin: "https://dashboard.example.test", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ action: "dashboard-sign-in", email: owner, password: "synthetic-password" }) });
    assert.equal(login.status, 303);
    const initial = cookies(login);
    assert.ok(initial[accessCookie]);
    assert.ok(initial[refreshCookie]);
    const saved = readRefreshSession(initial[refreshCookie], secret);
    assert.ok(saved.expiresAt > Date.now() + 6 * 24 * 60 * 60 * 1000);

    failRefresh = true;
    const unavailable = await fetch(base + "/sales/admin-accounts", { redirect: "manual",
      headers: { Cookie: `${refreshCookie}=${encodeURIComponent(initial[refreshCookie])}` } });
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.getSetCookie().length, 0);
    failRefresh = false;

    const resumed = await fetch(base + "/sales/admin-accounts", { redirect: "manual",
      headers: { Cookie: `${refreshCookie}=${encodeURIComponent(initial[refreshCookie])}` } });
    assert.equal(resumed.status, 200);
    assert.match(await resumed.text(), /Create admin account/);
    assert.equal(calls.refresh, 1);
    const rotated = cookies(resumed);
    assert.equal(readRefreshSession(rotated[refreshCookie], secret).expiresAt, saved.expiresAt);

    const logout = await fetch(base + "/api/sales/pocket-hr", { method: "POST", redirect: "manual",
      headers: { Origin: "https://dashboard.example.test", "Content-Type": "application/x-www-form-urlencoded",
        Cookie: `${refreshCookie}=${encodeURIComponent(rotated[refreshCookie])}` },
      body: new URLSearchParams({ action: "sign-out" }) });
    assert.equal(logout.status, 303);
    assert.equal(cookies(logout)[refreshCookie], "");
    assert.equal(cookies(logout)[accessCookie], "");
    assert.equal(calls.logout, 1);
  } finally {
    app?.kill("SIGTERM");
    if (upstream) await new Promise(resolve => upstream.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});
