import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";

const base = process.env.SALES_TEST_URL || "http://127.0.0.1:3001";

test("live Dashboard offers only email and password sign-in", async () => {
  const response = await fetch(base + "/sales/sign-in");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /name="email"/);
  assert.match(html, /name="password"/);
  assert.doesNotMatch(html, /name="passcode"|Admin passcode|sign-in with email and password<\/summary>/i);
});

test("legacy passcode action cannot establish a Dashboard session", async () => {
  const response = await fetch(base + "/api/sales/pocket-hr", {
    method: "POST",
    headers: { origin: "https://dashboard.example.test", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ action: "sign-in", passcode: "1234" }),
    redirect: "manual",
  });
  assert.equal(response.status, 303);
  assert.match(response.headers.get("location") ?? "", /\/sales\/sign-in\?error=credentials/);
  assert.equal(response.headers.get("set-cookie"), null);
});

test("legacy Pocket HR cookie cannot open the Dashboard", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage();
    await page.context().addCookies([{
      name: "pocket_hr_session", value: "a".repeat(64), url: base,
    }]);
    await page.goto(base + "/sales");
    await page.waitForURL("**/sales/sign-in");
    assert.equal(new URL(page.url()).pathname, "/sales/sign-in");
  } finally {
    await browser.close();
  }
});
