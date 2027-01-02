import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("ledger.onboarding.complete", "true");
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
      const request = indexedDB.open("ledger-storage", 2);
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

test("reports a clear save failure when IndexedDB is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", {
      configurable: true,
      value: {
        open() {
          const request = {};
          queueMicrotask(() => {
            request.error = new Error("IndexedDB disabled in recovery test");
            request.onerror?.({ target: request });
          });
          return request;
        }
      }
    });
  });
  await page.goto("/");
  await expect(page.locator("#root")).not.toBeEmpty();
  await page.getByRole("button", { name: "Transactions" }).click();
  await page.getByRole("button", { name: "Add transaction" }).first().click();
  await page.getByLabel("Description").fill("Storage recovery check");
  await page.getByLabel("Amount").fill("4.25");
  await page.getByRole("button", { name: "Save transaction" }).click();
  await expect(page.getByRole("status")).toHaveAttribute("title", /local save failed/i);
  await expect(page.getByText("Ledger storage is not ready or unavailable. No changes were saved.", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Add transaction" })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ledger.data.v1") || "{}"));
  expect(saved.entries?.some(item => item.title === "Storage recovery check")).toBe(false);
});

test("sequential edits stay synchronized across two open tabs", async ({ page, context }) => {
  const second = await context.newPage();
  await second.addInitScript(() => {
    localStorage.setItem("ledger.onboarding.complete", "true");
    localStorage.setItem("ledger.data.v1", JSON.stringify({
      currency: "EUR",
      entries: [{ id: "e2e-transaction", date: "2027-01-02", type: "expense", amount: 12.5, title: "E2E test transaction", category: "Food & drink", account: "card" }],
      budgets: {}, goals: [], pots: [], recurring: [], subscriptions: [], templates: [],
      assets: [], liabilities: [], peopleBalances: [], categories: { income: [], expense: [] }
    }));
  });
  await page.goto("/");
  await second.goto("/");
  await page.getByRole("button", { name: "Transactions" }).click();
  await page.getByRole("button", { name: "Add transaction" }).first().click();
  await page.getByLabel("Description").fill("Created in first tab");
  await page.getByLabel("Amount").fill("6");
  await page.getByRole("button", { name: "Save transaction" }).click();
  await expect(second.getByText("Created in first tab", { exact: true })).toBeVisible();

  await second.getByRole("button", { name: "Transactions" }).click();
  await second.getByRole("button", { name: "Add transaction" }).first().click();
  await second.getByLabel("Description").fill("Created in second tab");
  await second.getByLabel("Amount").fill("8");
  await second.getByRole("button", { name: "Save transaction" }).click();
  await expect(page.getByText("Created in second tab", { exact: true })).toBeVisible();
  await second.close();
});


test("desktop navigation exposes the current page consistently", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "The mobile project checks the More menu separately.");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await expect(navigation).toBeVisible();
  const buttons = navigation.locator("button");
  await expect(buttons).toHaveCount(6);
  // Ledger intentionally uses its compact bottom navigation at desktop and mobile widths.
  for (let index = 0; index < 5; index += 1) {
    const button = buttons.nth(index);
    await button.click();
    const boundary = page.locator(".app-error-boundary");
    if (await boundary.count()) throw new Error("Navigation render failed for " + (await button.innerText()) + ": " + (await boundary.locator("pre").textContent()));
    await expect(button).toHaveAttribute("aria-current", "page");
  }
});
test("mobile More navigation and dark theme remain usable across every screen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile navigation is covered in the mobile project.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("navigation", { name: "More navigation" }).getByRole("button", { name: "Settings" }).click();
  await page.getByText("Appearance", { exact: true }).first().click();
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator(".shell")).toHaveClass(/theme-dark/);
  const primary = ["Overview", "Transactions", "Calendar", "Insights", "Goals"];
  const secondary = ["Upcoming", "Recurring", "Subscriptions", "Reminders", "Planning", "Settings"];
  for (const name of [...primary, ...secondary]) {
    if (primary.includes(name)) {
      await page.getByRole("button", { name, exact: true }).click();
    } else {
      await page.getByRole("button", { name: "More" }).click();
      await page.getByRole("navigation", { name: "More navigation" }).getByRole("button", { name, exact: true }).click();
    }
    await expect(page.locator(".shell"), `screen ${name} should remain mounted`).toHaveClass(/theme-dark/);
    await expect(page.locator(".content h1").first()).toBeVisible();
    const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(dimensions.scroll, name + " should not cause horizontal page overflow").toBeLessThanOrEqual(dimensions.width + 1);
  }
});
