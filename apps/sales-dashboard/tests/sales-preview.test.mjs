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
    await page.getByText("Recent chats", { exact: true }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Payments", exact: true }).count(), 0);
    if (mobile) await page.getByRole("button", { name: "Toggle Sidebar" }).click();
    await page.getByRole("link", { name: "Chat", exact: true }).click();
    await page.getByRole("textbox", { name: "Search customers" }).fill("May");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.waitForURL("**/sales/chat?q=May");
    assert.equal(await page.getByRole("link", { name: /Kyaw Zin/ }).count(), 0);
    await page.getByRole("link", { name: /May Thazin/ }).click();
    await page.getByRole("list").getByText("I’ve transferred 65,000 MMK and attached the slip.").waitFor();
    await page.getByRole("link", { name: "Back to conversations" }).click();
    await page.waitForURL("**/sales/chat?q=May");
    await page.getByRole("link", { name: /May Thazin/ }).click();
    await page.getByRole("link", { name: "View order" }).click();
    await page.getByText("65,000 MMK", { exact: true }).waitFor();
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
  await page.goto("/sales/orders/PN-1042");
  await page.waitForURL("**/sales/sign-in");
  for (const url of ["/api/sales", "/api/sales/slip/PN-1042", "/api/sales/screenshot/PN-1042", "/api/sales/agent-catalogue"]) {
    assert.equal((await page.request.get(url)).status(), 401);
  }
  await page.getByRole("button", { name: "Test restricted access" }).click();
  await page.getByRole("heading", { name: "Sales access required" }).waitFor();
  assert.equal((await page.goto("/sales/orders/PN-1042"))?.status(), 403);
  for (const url of ["/api/sales", "/api/sales/slip/PN-1042", "/api/sales/screenshot/PN-1042", "/api/sales/agent-catalogue"]) {
    assert.equal((await page.request.get(url)).status(), 403);
  }
  assert.equal((await page.request.post("/api/sales/review/PN-1042", { headers: { origin } })).status(), 403);
}));

test("Empty records and search results render an empty state", async () => inBrowser(async page => {
  await openWorkspace(page);
  await page.goto("/sales?scenario=empty");
  await page.getByText("No sales records", { exact: true }).waitFor();
  await page.getByRole("link", { name: /Transfers to review 0/ }).waitFor();
  await page.goto("/sales/orders");
  await page.getByRole("textbox", { name: "Search customers" }).fill("nobody");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByText("No matching customers").waitFor();
}));

test("Old payment links open the order review page", async () => inBrowser(async page => {
  await openWorkspace(page);
  await page.goto("/sales/payments/PN-1042");
  await page.waitForURL("**/sales/orders/PN-1042");
  await page.getByRole("button", { name: "Approve", exact: true }).waitFor();
  await page.getByRole("link", { name: "Open test slip" }).waitFor();
}));

test("Failed review stays unconfirmed and blocks activation", async () => inBrowser(async page => {
  await openWorkspace(page);
  await page.goto("/sales/orders/PN-1041");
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
  await page.goto("/sales/orders/PN-1039");
  await page.getByRole("button", { name: "Simulate MMQR send" }).click();
  await page.getByText("MMQR send simulated.").waitFor();
  await page.locator("dl").getByText("Awaiting transfer", { exact: true }).waitFor();
}));

test("Saving and editing services updates the test agent catalogue immediately", async () => inBrowser(async page => {
  await openWorkspace(page);
  await page.getByRole("link", { name: "Services" }).click();
  await page.getByLabel("Service name").fill("Payroll setup");
  await page.getByLabel("Price (MMK)").fill("75000");
  await page.getByLabel("Service description").fill("Payroll onboarding for a small team.");
  await page.getByLabel("Customer reply style").fill("Explain in Burmese with two short bullets.");
  await page.getByRole("button", { name: "Save and activate" }).click();
  await page.getByText("Active in test catalogue").waitFor();
  const catalogue = async () => (await (await page.request.get("/api/sales/agent-catalogue")).json()).services;
  const entries = await catalogue();
  assert.match(entries[0].factKey, /^[a-f0-9-]{36}$/);
  assert.deepEqual(entries, [{
    factKey: entries[0].factKey, title: "Payroll setup", priceMMK: 75000, description: "Payroll onboarding for a small team.",
    replyStyle: "Explain in Burmese with two short bullets.", isActive: true,
  }]);
  await page.getByRole("button", { name: /Payroll setup/ }).click();
  await page.getByLabel("Price (MMK)").fill("80000");
  await page.getByRole("button", { name: "Save and activate" }).click();
  await page.getByText("Active in test catalogue").waitFor();
  assert.equal((await catalogue())[0].priceMMK, 80000);
  await page.getByRole("button", { name: "Add service" }).click();
  assert.equal(await page.getByLabel("Service name").inputValue(), "");
  await page.reload();
  await page.getByRole("button", { name: /Payroll setup.*80,000 MMK/ }).waitFor();
}));

test("Chat pause, resume, and manual reply persist", async () => inBrowser(async page => {
  await openWorkspace(page);
  await page.goto("/sales/chat/PN-1042");
  await page.getByRole("button", { name: "Pause Agent" }).click();
  await page.getByText("Agent paused", { exact: true }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Resume Agent" }).click();
  await page.getByText("Agent active", { exact: true }).waitFor();
  await page.getByRole("textbox", { name: "Admin reply" }).fill("I will review this transfer.");
  await page.getByRole("button", { name: "Send test reply" }).click();
  await page.locator("ol").getByText("I will review this transfer.").waitFor();
  await page.reload();
  await page.getByText("Agent paused", { exact: true }).waitFor();
  assert.equal(await page.locator("ol").getByText("I will review this transfer.").count(), 1);
}));

for (const mobile of [false, true]) {
  test(`${mobile ? "Mobile" : "Desktop"} order approval and email activation`, async () => inBrowser(async page => {
    await openWorkspace(page);
    const proofRequests = [];
    page.on("request", request => {
      if (/\/api\/sales\/(screenshot|slip)\//.test(request.url())) proofRequests.push(request.url());
    });
    await page.goto("/sales/orders/PN-1042");
    await page.getByRole("link", { name: "View Screenshot" }).waitFor();
    assert.deepEqual(proofRequests, []);
    const image = await page.request.get(await page.getByRole("link", { name: "View Screenshot" }).getAttribute("href"));
    assert.equal(image.status(), 200);
    assert.match(image.headers()["content-type"], /image\/png/);
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    const approved = page.getByRole("button", { name: "Approved", exact: true });
    await approved.waitFor();
    assert.ok(await approved.isDisabled());
    assert.equal(await page.getByRole("button", { name: "Reject", exact: true }).count(), 0);
    await page.reload();
    await approved.waitFor();
    const replay = await page.request.post("/api/sales/approve/PN-1042", { headers: { origin } });
    assert.equal((await replay.json()).duplicate, true);
    assert.equal((await page.request.post("/api/sales/reject/PN-1042", { headers: { origin } })).status(), 409);
    await page.getByRole("link", { name: "View activation" }).click();
    await page.getByText("may@example.test", { exact: true }).waitFor();
    assert.equal((await page.request.post("/api/sales/done/PN-1042", {
      headers: { origin }, form: { password: " " },
    })).status(), 400);
    await page.getByLabel("Test password").fill("test-secret-value");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.getByText("Account ready", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Test password").count(), 0);
    const data = await (await page.request.get("/api/sales")).text();
    assert.ok(!data.includes("test-secret-value"));
  }, mobile));
}

test("Rejected orders cannot activate", async () => inBrowser(async page => {
  await openWorkspace(page);
  await page.goto("/sales/orders/PN-1041");
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  const declined = page.getByRole("button", { name: "Rejected", exact: true });
  await declined.waitFor();
  assert.ok(await declined.isDisabled());
  assert.equal((await page.request.post("/api/sales/done/PN-1041", {
    headers: { origin }, form: { password: "test-secret-value" },
  })).status(), 409);
}));

test("Knowledge admins can add, find and remove an entry without exposing it to other sessions", async () => inBrowser(async page => {
  const make = (action, data = {}) => ({ headers: { origin }, form: { action, ...data } });
  const endpoint = "/api/sales/knowledge";
  assert.equal((await page.request.post(endpoint, make("add"))).status(), 401);
  await openWorkspace(page);
  await page.getByRole("button", { name: "Toggle Sidebar" }).click();
  await page.getByRole("link", { name: "Knowledge Base" }).click();
  await page.getByRole("heading", { name: "Knowledge Base" }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.getByText("Add knowledge", { exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Leave workflow");
  await page.getByLabel("Agent category").first().selectOption("sop");
  await page.getByLabel("Language", { exact: true }).selectOption("en");
  await page.getByLabel("Knowledge text").fill("Record approval before updating the leave register.");
  await page.getByRole("button", { name: "Add entry" }).click();
  await page.getByText("Knowledge entry added.").waitFor();
  await page.getByText("Leave workflow", { exact: true }).waitFor();
  await page.getByLabel("Search by title").fill("Leave");
  await page.getByLabel("Agent category").last().selectOption("sop");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.waitForURL("**/sales/knowledge?q=Leave&target=sop");
  await page.getByText("Leave workflow", { exact: true }).click();
  await page.getByText("Record approval before updating the leave register.").waitFor();
  await page.getByRole("button", { name: "Delete entry" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  assert.equal(await page.getByRole("button", { name: "Confirm delete" }).count(), 0);
  await inBrowser(async other => {
    await openWorkspace(other);
    await other.goto("/sales/knowledge");
    await other.getByText("No knowledge entries found.").waitFor();
  });
  await page.getByRole("button", { name: "Delete entry" }).click();
  await page.getByText("Permanently delete “Leave workflow” from the Knowledge Base?", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await page.getByText("No knowledge entries found.").waitFor();
  await page.reload();
  await page.getByText("No knowledge entries found.").waitFor();
  assert.equal((await page.request.post(endpoint, make("add", { target: "unknown" }))).status(), 400);
  assert.equal((await page.request.post(endpoint, { headers: { origin: "https://outside.invalid" }, form: { action: "delete" } })).status(), 403);
  assert.equal((await page.request.post(endpoint, make("delete", { id: "1" }))).status(), 400);
}, true));

test("Restricted viewers cannot read or change knowledge", async () => inBrowser(async page => {
  await page.goto("/sales/sign-in");
  await page.getByRole("button", { name: "Test restricted access" }).click();
  const response = await page.goto("/sales/knowledge");
  assert.equal(response?.status(), 403);
  assert.equal((await page.request.post("/api/sales/knowledge", {
    headers: { origin }, form: { action: "delete", id: "1", confirm: "1" },
  })).status(), 403);
}));
