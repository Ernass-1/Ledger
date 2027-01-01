import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("ledger.data.v1", JSON.stringify({
      currency: "EUR",
      entries: [{ id: "e2e-transaction", date: "2027-01-02", type: "expense", amount: 12.5, title: "E2E test transaction", category: "Food & drink", account: "card" }],
      budgets: {}, goals: [], pots: [], recurring: [], subscriptions: [], templates: [],
      assets: [], liabilities: [], peopleBalances: [], categories: { income: [], expense: [] }
    }));
  });
});

test("app boots and displays a seeded transaction", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("#root")).not.toBeEmpty();
  await page.getByRole("button", { name: "Transactions" }).click();
  await expect(page.getByText("E2E test transaction", { exact: true })).toBeVisible();
});

test("legacy local data is migrated into IndexedDB", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#root")).not.toBeEmpty();
  await page.waitForFunction(async () => {
    try {
      const request = indexedDB.open("ledger-storage", 1);
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const row = await new Promise((resolve, reject) => {
        const get = db.transaction("records", "readonly").objectStore("records").get("primary");
        get.onsuccess = () => resolve(get.result);
        get.onerror = () => reject(get.error);
      });
      db.close();
      return row?.data?.entries?.some(item => item.id === "e2e-transaction") === true;
    } catch { return false; }
  });
});

test("offline reload serves the installed app shell", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker?.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#root")).not.toBeEmpty();
  await expect(page.getByText("E2E test transaction", { exact: true })).toBeVisible();
});

test("no critical accessibility violations on the main screen", async ({ page }) => {
  await page.goto("/");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const critical = results.violations.filter(item => item.impact === "critical");
  expect(critical, JSON.stringify(critical.map(item => ({ id: item.id, description: item.description })))).toEqual([]);
});
