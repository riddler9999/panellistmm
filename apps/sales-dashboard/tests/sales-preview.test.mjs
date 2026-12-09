import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";

const baseURL = process.env.SALES_TEST_URL || "http://127.0.0.1:3000";
const origin = new URL(baseURL).origin;
const signIn = "Enter test workspace";

async function inBrowser(testBody, mobile = false) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    const page = await browser.newPage({
      baseURL,
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    await testBody(page);
  } finally {
    await browser.close();
  }
}

async function openWorkspace(page) {
  await page.goto("/sales");
  await page.getByRole("button", { name: signIn }).click();
  await page.getByRole("heading", { name: "Sales overview" }).waitFor();
}

for (const mobile of [false, true]) {
  test(`${mobile ? "Mobile" : "Desktop"} customer workflow`, async () => inBrowser(async page => {
    await openWorkspace(page);
    await page.getByRole("link", { name: /Transfers to review 2/ }).waitFor();
    await page.getByRole("link", { name: /Open orders 4/ }).waitFor();
    if (mobile) await page.getByRole("button", { name: "Toggle Sidebar" }).click();
    await page.getByRole("link", { name: "Chat", exact: true }).click();
    await page.getByRole("textbox", { name: "Search customers" }).fill("May");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.waitForURL("**/sales/chat?q=May");
    assert.equal(await page.getByRole("link", { name: /Kyaw Zin/ }).count(), 0);
    await page.getByRole("link", { name: /May Thazin/ }).click();
    await page.getByText("I’ve transferred 65,000 MMK and attached the slip.").waitFor();
    await page.getByRole("link", { name: "Back to conversations" }).click();
    await page.waitForURL("**/sales/chat?q=May");
    await page.getByRole("link", { name: /May Thazin/ }).click();
    await page.getByRole("link", { name: "View order" }).click();
    await page.getByText("65,000 MMK", { exact: true }).waitFor();
    await page.getByRole("link", { name: "View payment" }).click();
    const slip = await page.request.get("/api/sales/slip/PN-1042");
    assert.equal(slip.status(), 200);
    assert.match(slip.headers()["content-type"], /application\/pdf/);
    assert.match(await slip.text(), /DEMO-MMQR-1042/);
    await page.getByRole("link", { name: "Open test slip" }).waitFor();
    await page.getByRole("button", { name: "Run test payment review" }).click();
    await page.locator("dl").getByText("Payment confirmed", { exact: true }).waitFor();
    await page.getByRole("link", { name: "View activation" }).click();
    await page.getByRole("button", { name: "Request test activation" }).click();
    await page.getByText("Request PN-1042-ACT is awaiting account team confirmation.").waitFor();
    await page.reload();
    await page.locator("dl").getByText("Awaiting confirmation", { exact: true }).waitFor();
    assert.equal(await page.locator("dl").getByText("Account ready", { exact: true }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByRole("link", { name: "Back to requests" }).click();
    await page.waitForURL("**/sales/activation");
  }, mobile));
}

test("Anonymous and restricted sessions deny page, API, and slip access", async () => inBrowser(async page => {
  await page.goto("/sales/payments/PN-1042");
  await page.waitForURL("**/sales/sign-in");
  for (const url of ["/api/sales", "/api/sales/slip/PN-1042"]) {
    assert.equal((await page.request.get(url)).status(), 401);
  }
  await page.getByRole("button", { name: "Test restricted access" }).click();
  await page.getByRole("heading", { name: "Sales access required" }).waitFor();
  assert.equal((await page.goto("/sales/payments/PN-1042"))?.status(), 403);
  for (const url of ["/api/sales", "/api/sales/slip/PN-1042"]) {
    assert.equal((await page.request.get(url)).status(), 403);
  }
  assert.equal((await page.request.post("/api/sales/review/PN-1042", { headers: { origin } })).status(), 403);
}));

test("Empty records and search results render an empty state", async () => inBrowser(async page => {
  await openWorkspace(page);
  await page.getByRole("link", { name: "Show empty workspace" }).click();
  await page.getByText("No sales records", { exact: true }).waitFor();
  await page.getByRole("link", { name: /Transfers to review 0/ }).waitFor();
  await page.goto("/sales/orders");
  await page.getByRole("textbox", { name: "Search customers" }).fill("nobody");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByText("No matching customers").waitFor();
}));

test("Failed review stays unconfirmed and blocks activation", async () => inBrowser(async page => {
  await openWorkspace(page);
  await page.goto("/sales/payments/PN-1041");
  await page.getByRole("button", { name: "Run test payment review" }).click();
  await page.locator("dl").getByText("Review failed", { exact: true }).waitFor();
  await page.getByText("The test workflow failed. Payment is still unconfirmed.").waitFor();
  await page.getByRole("link", { name: "View activation" }).click();
  await page.getByText("Payment confirmation is required before requesting activation.").waitFor();
  assert.equal((await page.request.post("/api/sales/activate/PN-1041", { headers: { origin } })).status(), 409);
}));

test("Concurrent workflow requests return one result and one replay", async () => inBrowser(async page => {
  await openWorkspace(page);
  assert.equal((await page.request.post("/api/sales/review/PN-1042", { headers: { origin: "https://outside.invalid" } })).status(), 403);
  for (const [action, status] of [["review", "payment_confirmed"], ["activate", "account_pending"]]) {
    const responses = await Promise.all(
      [1, 2].map(() => page.request.post(`/api/sales/${action}/PN-1042`, { headers: { origin } })),
    );
    assert.deepEqual(responses.map(response => response.status()), [200, 200]);
    const results = await Promise.all(responses.map(response => response.json()));
    assert.deepEqual(results.map(result => result.status), [status, status]);
    assert.deepEqual(results.map(result => result.duplicate).sort(), [false, true]);
  }
}));

test("MMQR action uses a synthetic result", async () => inBrowser(async page => {
  await openWorkspace(page);
  await page.goto("/sales/payments/PN-1039");
  await page.getByRole("button", { name: "Simulate MMQR send" }).click();
  await page.getByText("MMQR send simulated.").waitFor();
  await page.locator("dl").getByText("Awaiting transfer", { exact: true }).waitFor();
}));
