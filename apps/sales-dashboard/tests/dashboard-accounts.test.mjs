import assert from "node:assert/strict";
import { test } from "node:test";
import { dashboardAccounts } from "../src/lib/dashboard/accounts.ts";

const config = { origin: "https://supabase.example", serviceKey: "service-fixture", publishableKey: "public-fixture", superadminEmail: "owner@example.test" };
const email = "admin@example.test";
const password = "synthetic-test-password";
const token = "header.payload.signature";
test("Provisioning grants Dashboard Admin in server-managed metadata", async () => {
  const accounts = dashboardAccounts(config, async (url, init) => {
    assert.equal(url, config.origin + "/auth/v1/admin/users");
    assert.equal(init.headers.apikey, config.serviceKey);
    assert.deepEqual(JSON.parse(init.body), {
      email, password, email_confirm: true, app_metadata: { panellist_dashboard_role: "admin" },
    });
    return Response.json({ id: "test-user" });
  });
  assert.equal(await accounts.createAdmin(email, password), 201);
  const existing = dashboardAccounts(config, async () => Response.json({ code: "email_exists" }, { status: 422 }));
  assert.equal(await existing.createAdmin(email, password), 409);
});

test("Session verification accepts the server-managed role and rejects user metadata", async () => {
  for (const [user, expected] of [
    [{ app_metadata: { panellist_dashboard_role: "admin" } }, { status: 200, superadmin: false }],
    [{ user_metadata: { panellist_dashboard_role: "admin" } }, { status: 403 }],
    [{ email, app_metadata: { panellist_dashboard_role: "superadmin" } }, { status: 403 }],
    [{ email: config.superadminEmail, app_metadata: { panellist_dashboard_role: "superadmin" } },
      { status: 200, superadmin: true }],
  ]) {
    const accounts = dashboardAccounts(config, async (url, init) => {
      assert.equal(url, config.origin + "/auth/v1/user");
      assert.equal(init.headers.apikey, config.publishableKey);
      assert.equal(init.headers.Authorization, "Bearer " + token);
      return Response.json(user);
    });
    assert.deepEqual(await accounts.verify(token), expected);
    assert.deepEqual(await accounts.verify("malformed-token"), { status: 401 });
  }
});

test("Admin sign-in uses the public key and returns a bounded session", async () => {
  const accounts = dashboardAccounts(config, async (url, init) => {
    assert.equal(url, config.origin + "/auth/v1/token?grant_type=password");
    assert.equal(init.headers.apikey, config.publishableKey);
    assert.deepEqual(JSON.parse(init.body), { email, password });
    return Response.json({
      user: { app_metadata: { panellist_dashboard_role: "admin" } },
      access_token: token, refresh_token: "not-returned", expires_in: 7200,
    });
  });
  assert.deepEqual(await accounts.signIn(email, password), { status: 200, token, maxAge: 3600 });
});
