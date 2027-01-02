import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("mobile More navigation supports touch, keyboard dismissal and accessible screen changes", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ledger.data.v1", JSON.stringify({
    currency: "EUR", entries: [], budgets: {}, goals: [], pots: [], recurring: [], subscriptions: [],
    templates: [], assets: [], liabilities: [], peopleBalances: [], categories: { income: [], expense: [] }
  })));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const more = nav.getByRole("button", { name: "More" });
  await more.click();
  const menu = page.getByRole("navigation", { name: "More navigation" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("button", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  await menu.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-page-heading h1")).toHaveText("Settings");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const seriousViolations = results.violations.filter(item => ["critical", "serious", "moderate"].includes(item.impact));
  console.log("Mobile Settings accessibility violations:", JSON.stringify(seriousViolations.map(item => ({ id: item.id, impact: item.impact, nodes: item.nodes.map(node => ({ target: node.target, summary: node.failureSummary })) }))));
  expect(seriousViolations.map(item => item.id)).toEqual([]);
});
