import assert from "node:assert/strict";
import { test } from "node:test";
import { dashboardAccounts } from "../src/lib/dashboard/accounts.ts";

const config = { origin: "https://supabase.example", serviceKey: "service-fixture", publishableKey: "public-fixture" };
const email = "admin@example.test";
const password = "synthetic-test-password";
const token = "header.payload.signature";
const owner = "00000000-0000-4000-8000-000000000001";

test("Superadmin is resolved by the configured Pocket HR account and verified email", async () => {
  const accounts = dashboardAccounts(config, async url => {
    const request = new URL(url);
    assert.equal(request.pathname, "/rest/v1/pocket_hr_accounts");
    assert.equal(request.searchParams.get("id"), "eq." + owner);
    assert.equal(request.searchParams.get("role"), "eq.Admin");
    assert.equal(request.searchParams.get("disabled_at"), "is.null");
    return Response.json([{ email: " ADMIN@EXAMPLE.TEST " }]);
  });
  assert.equal(await accounts.ownsSuperadmin(owner, email), true);
  assert.equal(await accounts.ownsSuperadmin(owner, "other@example.test"), false);
  assert.equal(await accounts.ownsSuperadmin(undefined, email), false);
});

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
    [{ app_metadata: { panellist_dashboard_role: "admin" } }, 200],
    [{ user_metadata: { panellist_dashboard_role: "admin" } }, 403],
    [{ app_metadata: { panellist_dashboard_role: "superadmin" } }, 403],
  ]) {
    const accounts = dashboardAccounts(config, async (url, init) => {
      assert.equal(url, config.origin + "/auth/v1/user");
      assert.equal(init.headers.apikey, config.publishableKey);
      assert.equal(init.headers.Authorization, "Bearer " + token);
      return Response.json(user);
    });
    assert.equal(await accounts.verify(token), expected);
    assert.equal(await accounts.verify("malformed-token"), 401);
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
