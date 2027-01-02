import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

const today = () => new Date().toISOString().slice(0, 10);

function seedData(overrides = {}) {
  return {
    currency: "EUR",
    entries: [{ id: "feature-seed", date: today(), type: "expense", amount: 12.5, title: "Feature seed transaction", category: "Food & drink", account: "card" }],
    budgets: {}, budgetRollover: {}, goals: [], pots: [], recurring: [], subscriptions: [], templates: [],
    assets: [], liabilities: [], peopleBalances: [], categories: { income: [], expense: [] },
    budgetSnapshots: [], netWorthSnapshots: [], reminders: [], plannedCashflow: [], cashflowScenarios: [],
    ...overrides
  };
}

async function boot(page, data = seedData()) {
  await page.addInitScript(value => { localStorage.setItem("ledger.data.v1", JSON.stringify(value)); localStorage.setItem("ledger.onboarding.complete","true"); }, data);
  await page.goto("/");
  const boundary = page.locator(".app-error-boundary");
  if (await boundary.count()) throw new Error("Ledger initial render failed: " + (await boundary.locator("pre").textContent()));
}


async function expectDialogAccessible(page) {
  const results = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.filter(item => ["critical", "serious", "moderate"].includes(item.impact)).map(item => ({ id: item.id, nodes: item.nodes.slice(0, 3).map(node => node.target) }))).toEqual([]);
}

async function readIndexedDBData(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("ledger-storage", 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const record = await new Promise((resolve, reject) => {
      const request = db.transaction("records", "readonly").objectStore("records").get("primary");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return record?.data || {};
  });
}

async function goTo(page, tab) {
  if (await page.locator(".mobile-nav").isVisible()) {
    const nav=page.locator(".mobile-nav"),menu=page.getByRole("navigation",{name:"More navigation"});
    const primary=["Overview","Transactions","Calendar","Insights","Goals"];
    if(primary.includes(tab)){
      if(await menu.isVisible())await page.keyboard.press("Escape");
      await nav.getByRole("button",{name:tab,exact:true}).click();
    }else{
      if(!(await menu.isVisible()))await nav.getByRole("button",{name:"More"}).click();
      await menu.getByRole("button",{name:tab,exact:true}).click();
      await expect(menu).toBeHidden({timeout:5000});
    }
  } else {
    await page.locator(".sidebar-nav").getByRole("button", { name: tab, exact: true }).click();
  }
  const boundary = page.locator(".app-error-boundary");
  if (await boundary.count()) throw new Error("Navigation render failed for " + tab + ": " + (await boundary.locator("pre").textContent()));
}

async function addTransaction(page, title, amount, type = "expense") {
  await goTo(page, "Transactions");
  await page.getByRole("button", { name: "Add transaction" }).click();
  if (type !== "expense") await page.getByRole("button", { name: type === "income" ? "Income" : "Transfer", exact: true }).click();
  await page.getByLabel("Description").fill(title);
  await page.getByLabel("Amount").fill(String(amount));
  await page.getByRole("button", { name: type === "transfer" ? "Transfer money" : "Save transaction" }).click();
  await expect(page.getByRole("dialog", { name: "Add transaction" })).toHaveCount(0);
}

test.describe("Ledger feature workflows", () => {

  test("imports balance history chronologically with distinct opening card and cash records", async ({ page }) => {
    await boot(page, seedData({ entries: [] }));
    await goTo(page, "Settings");
    const csv = [
      "Date,Card balance,Cash balance",
      "2025-01-10,130,40",
      "2025-01-01,100,50",
      "2025-01-05,120,45",
      "2025-01-10,150,42"
    ].join("\n");
    await page.locator('input[type="file"][accept*=".xlsx"]').setInputFiles({
      name: "balance-history.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv)
    });
    const preview = page.getByRole("dialog", { name: "Preview and map columns" });
    await expect(preview).toBeVisible();
    await expectDialogAccessible(page);
    await expect(preview).toContainText("Valid rows: 4");
    await expect(preview).toContainText("Rejected rows: 0");
    await expect(preview).toContainText("Duplicates: 1");
    await expect(preview.locator(".import-column-mapping label").nth(0).locator("select")).toHaveValue("0");
    await preview.getByRole("button", { name: "Continue to import" }).click();
    const confirm = page.getByRole("dialog", { name: "Confirm action" });
    await expect(confirm).toBeVisible();
    await expectDialogAccessible(page);
    await confirm.getByRole("button", { name: "Import balances" }).click();
    await expect.poll(async () => (await readIndexedDBData(page)).entries?.filter(item => item.note === "Imported from spreadsheet").length || 0).toBe(6);
    const saved = await readIndexedDBData(page);
    const imported = saved.entries.filter(item => item.note === "Imported from spreadsheet");
    expect(imported).toHaveLength(6);
    expect(new Set(imported.map(item => item.id)).size).toBe(6);
    expect(imported.filter(item => item.date === "2025-01-01").map(item => [item.title, item.amount, item.type, item.account])).toEqual([
      ["Opening card balance", 100, "income", "card"],
      ["Opening cash balance", 50, "income", "cash"]
    ]);
    expect(imported.filter(item => item.date === "2025-01-05").map(item => [item.title, item.amount, item.type, item.account])).toEqual([
      ["Card balance change", 20, "income", "card"],
      ["Cash balance change", 5, "expense", "cash"]
    ]);
    expect(imported.filter(item => item.date === "2025-01-10").map(item => [item.title, item.amount, item.type, item.account])).toEqual([
      ["Card balance change", 30, "income", "card"],
      ["Cash balance change", 3, "expense", "cash"]
    ]);
  });


  test("budget summary separates budgeted, unbudgeted and overall spending", async ({ page }) => {
    await boot(page, seedData({
      entries: [
        { id: "budget-food", date: today(), type: "expense", amount: 40, title: "Budgeted food", category: "Food & drink", account: "card" },
        { id: "budget-transport", date: today(), type: "expense", amount: 200, title: "Unbudgeted transport", category: "Transport", account: "card" }
      ],
      budgets: { "Food & drink": 100 }
    }));
    await goTo(page, "Overview");
    const summary = page.locator(".budget-summary-grid");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("Total available budget");
    await expect(summary).toContainText("Spent in budgeted categories");
    await expect(summary).toContainText("Remaining budget");
    await expect(summary).toContainText("Unbudgeted-category spending");
    await expect(summary).toContainText("Overall monthly spending");
    const values = await summary.locator("strong").allTextContents();
    expect(values).toEqual(["€100.00", "€40.00", "€60.00", "€200.00", "€240.00"]);
  });


  test("bulk deletion confirms hidden selections and supports undo", async ({ page }) => {
    await boot(page, seedData({ entries: [
      { id: "bulk-visible", date: today(), type: "expense", amount: 10, title: "Visible selected", category: "Food & drink", account: "card" },
      { id: "bulk-hidden", date: today(), type: "expense", amount: 20, title: "Hidden selected", category: "Transport", account: "card" }
    ] }));
    await goTo(page, "Transactions");
    await page.getByRole("checkbox", { name: "Select Visible selected" }).check();
    await page.getByRole("checkbox", { name: "Select Hidden selected" }).check();
    await page.getByPlaceholder("Search transactions...").fill("Visible selected");
    await page.getByRole("button", { name: "Delete selected" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete selected transactions?" });
    await expect(dialog).toContainText("2 transactions");
    await expectDialogAccessible(page);
    await expect(dialog).toContainText("1 are hidden");
    await dialog.getByRole("button", { name: /Delete visible only/ }).click();
    await expect.poll(async()=>{const saved=await readIndexedDBData(page);return saved.entries.some(item=>item.id==="bulk-visible");}).toBe(false);
    const afterDelete=await readIndexedDBData(page);
    expect(afterDelete.entries.some(item=>item.id==="bulk-hidden")).toBe(true);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(async()=>(await readIndexedDBData(page)).entries.some(item=>item.id==="bulk-visible")).toBe(true);
    await page.getByPlaceholder("Search transactions...").fill("");
    await expect(page.getByText("Hidden selected")).toBeVisible();
  });

  test("creates expense, income and transfer transactions through the real form", async ({ page }) => {
    await boot(page);
    await addTransaction(page, "E2E groceries", 24.5, "expense");
    await expect(page.getByText("E2E groceries", { exact: true })).toBeVisible();
    await addTransaction(page, "E2E allowance", 80, "income");
    await expect(page.getByText("E2E allowance", { exact: true })).toBeVisible();
    await addTransaction(page, "E2E cash move", 15, "transfer");
    await expect(page.getByText("E2E cash move", { exact: true })).toBeVisible();
    const saved = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open("ledger-storage", 2); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const record = await new Promise((resolve, reject) => { const request = db.transaction("records", "readonly").objectStore("records").get("primary"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      db.close();
      return record?.data || {};
    });
    expect(saved.entries.filter(item => item.title.startsWith("E2E "))).toHaveLength(3);
    expect(saved.entries.find(item => item.title === "E2E cash move")?.type).toBe("transfer");
  });

  test("creates and edits savings goals and pots, including contribution controls and confirmation dialogs", async ({ page }) => {
    await boot(page);
    await goTo(page, "Goals");
    await page.locator("summary").filter({ hasText: "Create a savings pot" }).click();
    const potForm = page.locator("form.pot-create");
    await potForm.getByLabel("Pot name").fill("E2E emergency pot");
    await potForm.getByLabel("Target amount").fill("400");
    await potForm.getByRole("button", { name: "Create pot" }).click();
    await expect(page.getByText("E2E emergency pot", { exact: true })).toBeVisible();
    await page.getByLabel("Amount for E2E emergency pot").fill("25");
    await page.getByRole("button", { name: "Add money" }).click();
    await expect(page.getByText(/25\.00/).first()).toBeVisible();

    await page.locator("summary").filter({ hasText: "Create a savings goal" }).click();
    const goalForm = page.locator("details").filter({ has: page.locator("summary", { hasText: "Create a savings goal" }) }).locator("form");
    await goalForm.getByLabel("Goal name").fill("E2E study goal");
    await goalForm.getByLabel("Target amount").fill("600");
    await goalForm.getByRole("button", { name: "Create goal" }).click();
    await expect(page.getByText("E2E study goal", { exact: true })).toBeVisible();

    await page.getByTitle("Edit goal").click();
    const editDialog = page.getByRole("dialog", { name: "Edit savings goal" });
    await expect(editDialog).toBeVisible();
    await expectDialogAccessible(page);
    await editDialog.getByLabel("Savings goal name").fill("E2E revised goal");
    await editDialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("E2E revised goal", { exact: true })).toBeVisible();

    await page.getByTitle("Delete pot").click();
    const confirmation = page.getByRole("dialog", { name: "Delete savings pot?" });
    await expect(confirmation).toBeVisible();
    await expectDialogAccessible(page);
    await confirmation.getByRole("button", { name: "Keep pot" }).click();
    await expect(page.getByText("E2E emergency pot", { exact: true })).toBeVisible();
  });

  test("creates recurring income and a subscription, then records their due items", async ({ page }) => {
    await boot(page);
    await goTo(page, "Recurring");
    await page.locator("summary").filter({ hasText: "Add recurring transaction" }).click();
    await page.locator("form.goal-create").getByLabel("Description").fill("E2E recurring income");
    await page.locator("form.goal-create").getByLabel("Amount").fill("45");
    await page.locator("form.goal-create").getByRole("button", { name: "Income" }).click();
    await page.locator("form.goal-create").getByLabel("Next date").fill(today());
    await page.locator("form.goal-create").getByRole("button", { name: "Save schedule" }).click();
    await expect(page.getByText("E2E recurring income", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Record due transactions" }).click();
    await expect(page.getByRole("status").filter({ hasText: /transaction(?:s)? recorded/i })).toBeVisible();

    await goTo(page, "Subscriptions");
    await page.locator("summary").filter({ hasText: "Add subscription" }).click();
    await page.locator("form.subscription-create").getByLabel("Service name").fill("E2E test service");
    await page.locator("form.subscription-create").getByLabel("Price").fill("8.50");
    await page.locator("form.subscription-create").getByLabel("Next billing date").fill(today());
    await page.locator("form.subscription-create").getByRole("button", { name: "Save subscription" }).click();
    await expect(page.getByText("E2E test service", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Record payment" }).click();
    const saved = await readIndexedDBData(page);
    expect(saved.entries.some(item => item.title === "E2E test service" && item.subscriptionId)).toBe(true);
    expect(saved.subscriptions[0].nextDate).not.toBe(today());
  });

  test("creates a custom reminder and a cash-flow scenario with an assumption", async ({ page }) => {
    await boot(page);
    await goTo(page, "Reminders");
    await page.locator("summary").filter({ hasText: "My custom reminders" }).click();
    await page.getByLabel("Title").fill("E2E electricity reminder");
    await page.getByLabel("Due date").fill(today());
    await page.getByRole("button", { name: "Add reminder" }).click();
    await expect.poll(async () => (await readIndexedDBData(page)).reminders?.some(item => item.title === "E2E electricity reminder") === true).toBe(true);

    await goTo(page, "Planning");
    await page.getByLabel("Scenario name").fill("E2E extra income");
    await page.getByRole("button", { name: "Create scenario" }).click();
    await page.getByLabel("Selected scenario").selectOption({ label: "E2E extra income" });
    await page.getByLabel("Description").fill("E2E weekend work");
    await page.getByLabel("Date").fill(today());
    await page.getByLabel("Amount").fill("100");
    await page.getByRole("button", { name: "Add assumption" }).click();
    await expect.poll(async () => (await readIndexedDBData(page)).cashflowScenarios?.some(scenario => scenario.items?.some(item => item.title === "E2E weekend work")) === true).toBe(true);
    const saved = await readIndexedDBData(page);
    expect(saved.reminders.some(item => item.title === "E2E electricity reminder")).toBe(true);
    expect(saved.cashflowScenarios[0].items.some(item => item.title === "E2E weekend work")).toBe(true);
  });

  test("exports v2, imports a legacy v1 backup, and restores an on-device snapshot", async ({ page }, testInfo) => {
    await boot(page);
    await goTo(page, "Settings");
    await page.locator("summary").filter({ hasText: "Data management centre" }).click();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export backup file" }).click();
    const download = await downloadPromise;
    const exportedPath = testInfo.outputPath("ledger-export.json");
    await download.saveAs(exportedPath);
    const exported = JSON.parse(await readFile(exportedPath, "utf8"));
    expect(exported.backupVersion).toBe(2);
    expect(exported.entries.some(item => item.id === "feature-seed")).toBe(true);

    const legacy = {
      backupVersion: 1,
      currency: "EUR",
      entries: [{ id: "legacy-v1-entry", date: today(), type: "income", amount: 31, title: "E2E legacy import", category: "Gift", account: "cash" }]
    };
    await page.locator('input[type="file"]').setInputFiles({
      name: "ledger-v1-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(legacy))
    });
    const importDialog = page.getByRole("dialog", { name: "Confirm action" });
    await expect(importDialog).toBeVisible();
    await expectDialogAccessible(page);
    await importDialog.getByRole("button", { name: "Import backup" }).click();
    await expect(page.getByText(/Backup merged/)).toBeVisible();

    await page.getByRole("button", { name: "Create backup now" }).click();
    await expect(page.getByText("On-device backup created")).toBeVisible();
    await expect(page.getByText(/On-device restore points/)).toBeVisible();
    await page.getByRole("button", { name: "Preview restore" }).first().click();
    const restoreDialog = page.getByRole("dialog", { name: "Review data to restore" });
    await expect(restoreDialog).toBeVisible();
    await expectDialogAccessible(page);
    await restoreDialog.getByRole("button", { name: "Restore this backup" }).click();
    await expect(page.getByText("Backup restored")).toBeVisible();
    const restored = await readIndexedDBData(page);
    expect(restored.entries.some(item => item.title === "E2E legacy import")).toBe(true);
  });

  test("edits remain available offline and persist after reconnection", async ({ page, context }) => {
    await boot(page);
    await page.evaluate(() => navigator.serviceWorker?.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
    await context.setOffline(true);
    await addTransaction(page, "E2E offline edit", 19.75);
    await expect.poll(() => page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open("ledger-storage", 2); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const record = await new Promise((resolve, reject) => { const request = db.transaction("records", "readonly").objectStore("records").get("primary"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      db.close();
      return record?.data?.entries?.some(item => item.title === "E2E offline edit") === true;
    })).toBe(true);
    await context.setOffline(false);
    await expect.poll(async () => (await readIndexedDBData(page)).entries?.some(item => item.title === "E2E offline edit") === true).toBe(true);
    await page.reload();
    await expect(page.getByText("E2E offline edit", { exact: true })).toBeVisible();
  });

  test("IndexedDB saves succeed when the localStorage compatibility copy is unavailable", async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === "ledger.data.v1" || key === "ledger.autobackups.v1") {
          throw new DOMException("Quota exceeded", "QuotaExceededError");
        }
        return originalSetItem.call(this, key, value);
      };
    });
    await addTransaction(page, "E2E IndexedDB-only save", 27.5);
    await expect.poll(() => page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("ledger-storage", 2);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const result = await new Promise((resolve, reject) => {
        const request = db.transaction("records", "readonly").objectStore("records").get("primary");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return result?.data?.entries?.some(item => item.title === "E2E IndexedDB-only save") === true;
    })).toBe(true);
    await page.reload();
    await expect(page.getByText("E2E IndexedDB-only save", { exact: true })).toBeVisible();
  });

  test("on-device restore points are stored in IndexedDB, not localStorage", async ({ page }) => {
    await boot(page);
    await goTo(page, "Settings");
    await page.locator("summary").filter({ hasText: "Data management centre" }).click();
    await page.getByRole("button", { name: "Create backup now" }).click();
    await expect(page.getByText(/On-device restore points/)).toBeVisible();
    const result = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("ledger-storage", 2);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const backups = await new Promise((resolve, reject) => {
        const request = db.transaction("backups", "readonly").objectStore("backups").getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return { count: backups.length, legacy: localStorage.getItem("ledger.autobackups.v1") };
    });
    expect(result.count).toBeGreaterThan(0);
    expect(result.legacy).toBeNull();
  });

  test("renders a large transaction dataset in the actual interface", async ({ page }) => {
    const entries = Array.from({ length: 2500 }, (_, index) => ({
      id: "bulk-" + index, date: today(), type: "expense", amount: (index % 80) + 1,
      title: "Bulk interface transaction " + index, category: "Everyday", account: index % 2 ? "card" : "cash"
    }));
    await boot(page, seedData({ entries }));
    await goTo(page, "Transactions");
    await expect(page.locator(".page-heading h1")).toHaveText("Transactions");
    await expect(page.locator(".transactions-section .section-head h2")).toHaveText("All transactions");
    const transactionSummary = await page.locator(".transactions-section .section-head p").textContent();
    await expect(page.locator(".transaction-pagination"), "Pagination should render for 2,500 records; summary: " + transactionSummary).toBeVisible();
    await page.getByRole("button", { name: "Last page" }).click();
    await expect(page.getByText("Bulk interface transaction 2499", { exact: true })).toBeVisible({ timeout: 20000 });
    const count = await page.locator(".transaction").count();
    expect(count).toBeLessThanOrEqual(100);
  });


  for (const count of [10000, 50000]) {
    test("large-ledger workflow at " + count.toLocaleString() + " transactions", async ({ page }) => {
      test.setTimeout(90000);
      const entries=Array.from({length:count},(_,index)=>({id:"x"+index,date:today(),type:"expense",amount:(index%99)+1,title:"T"+index}));
      await boot(page,seedData({entries}));
      await goTo(page,"Transactions");
      await expect(page.getByText("T0",{exact:true})).toBeVisible({timeout:60000});
      const filterStarted=Date.now();
      await page.getByPlaceholder("Search transactions...").fill("T"+(count-1));
      await expect(page.getByText("T"+(count-1),{exact:true})).toBeVisible({timeout:30000});
      const filterMs=Date.now()-filterStarted;
      await page.getByRole("button",{name:"Edit T"+(count-1)}).click();
      const dialog=page.getByRole("dialog",{name:"Edit transaction"});
      await dialog.getByLabel("Description").fill("edited-"+count);
      await dialog.getByRole("button",{name:"Save changes"}).click();
      await page.getByPlaceholder("Search transactions...").fill("");
      await page.getByRole("button",{name:"Last page"}).click();
      await expect(page.getByText("edited-"+count,{exact:true})).toBeVisible();
      await expect.poll(async()=>{const saved=await readIndexedDBData(page);return saved.entries?.some(item=>item.title==="edited-"+count)||false;},{timeout:30000}).toBe(true);
      expect(filterMs).toBeLessThan(30000);
      if (count === 10000) {
        const insightsStarted = Date.now();
        await goTo(page, "Insights");
        await expect(page.locator(".insights-overview")).toBeVisible({ timeout: 30000 });
        const insightsRenderMs = Date.now() - insightsStarted;
        expect(insightsRenderMs, "Insights should render a 10k-transaction ledger without an excessive delay").toBeLessThan(30000);
      }
    });
  }


  test("BroadcastChannel synchronizes saved changes between open tabs", async ({ page }) => {
    await boot(page, seedData());
    const second=await page.context().newPage();
    await second.goto("/");
    await expect(second.getByText("Feature seed transaction",{exact:true})).toBeVisible();
    await addTransaction(page,"Cross-tab saved transaction",31.5);
    await expect(second.getByText("Cross-tab saved transaction",{exact:true})).toBeVisible({timeout:10000});
    await second.close();
  });

  test("runs accessibility checks across every major screen and an important dialog", async ({ page }) => {
    test.setTimeout(120000);
    await boot(page);
    const screens = ["Overview", "Transactions", "Calendar", "Insights", "Goals", "Upcoming", "Recurring", "Subscriptions", "Reminders", "Planning", "Settings"];
    const failures = [];
    for (const screen of screens) {
      await goTo(page, screen);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      failures.push(...results.violations
        .filter(item => item.impact === "critical" || item.impact === "serious" || item.impact === "moderate")
        .map(item => ({ screen, id: item.id, impact: item.impact, nodes: item.nodes.slice(0, 3).map(node => node.target) })));
    }
    await goTo(page, "Transactions");
    await page.getByRole("button", { name: "Add transaction" }).click();
    const dialogResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    failures.push(...dialogResults.violations
      .filter(item => item.impact === "critical" || item.impact === "serious" || item.impact === "moderate")
      .map(item => ({ screen: "transaction dialog", id: item.id, impact: item.impact, nodes: item.nodes.slice(0, 3).map(node => node.target) })));
    await page.getByRole("button",{name:"Close transaction dialog"}).click();
    await goTo(page,"Settings");
    const appearanceSummary=page.locator("summary").filter({hasText:"Appearance"});
    if(!(await appearanceSummary.evaluate(node=>node.parentElement.open)))await appearanceSummary.click();
    await page.getByRole("button",{name:"Dark",exact:true}).click();
    for(const screen of screens){
      await goTo(page,screen);
      const results=await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
      failures.push(...results.violations.filter(item=>item.impact==="critical"||item.impact==="serious"||item.impact==="moderate").map(item=>({screen:screen+" dark",id:item.id,impact:item.impact,nodes:item.nodes.slice(0,3).map(node=>node.target)})));
    }
    await goTo(page,"Transactions");
    const trigger=page.getByRole("button",{name:"Add transaction"});
    await trigger.click();
    const keyboardDialog=page.getByRole("dialog",{name:"Add transaction"});
    await expect(keyboardDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(keyboardDialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
  });

  test("edits a transaction and exercises both keep and confirm delete dialog actions", async ({ page }) => {
    await boot(page);
    await goTo(page, "Transactions");
    await page.getByRole("button", { name: "Edit Feature seed transaction" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit transaction" });
    await expectDialogAccessible(page);
    await editDialog.getByLabel("Description").fill("E2E edited transaction");
    await editDialog.getByLabel("Amount").fill("18.25");
    await editDialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("E2E edited transaction", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Delete E2E edited transaction" }).click();
    const confirmation = page.getByRole("dialog", { name: "Delete transaction?" });
    await expectDialogAccessible(page);
    await expect(confirmation).toContainText("E2E edited transaction");
    await expectDialogAccessible(page);
    await confirmation.getByRole("button", { name: "Keep transaction" }).click();
    await expect(page.getByText("E2E edited transaction", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Delete E2E edited transaction" }).click();
    const finalDeleteDialog=page.getByRole("dialog", { name: "Delete transaction?" });
    await expectDialogAccessible(page);
    await finalDeleteDialog.getByRole("button", { name: "Delete transaction" }).click();
    await expect(page.getByText("E2E edited transaction", { exact: true })).toHaveCount(0);
  });

  test("shows the financial timeline and applies a suggested category budget", async ({ page }) => {
    const current=new Date();
    const monthOffset=offset=>{const d=new Date(current.getFullYear(),current.getMonth()-offset,12);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-12";};
    const entries=[1,2,3].map((offset,index)=>({id:"timeline-"+index,date:monthOffset(offset),type:"expense",amount:40+index*10,title:"E2E timeline purchase "+index,category:"Food & drink",account:"card"}));
    await boot(page,seedData({entries,goals:[{id:"goal-timeline",name:"E2E travel goal",history:[{id:"goal-event",date:monthOffset(1),type:"contribution",amount:25}]}],peopleBalances:[{id:"person-timeline",person:"E2E Sam",direction:"owed",amount:20,remaining:20,status:"open",history:[{id:"repayment-event",date:monthOffset(1),type:"repayment",amount:5}]}]}));
    await goTo(page,"Insights");
    await page.locator("summary").filter({hasText:"Financial timeline"}).click();
    await expect(page.getByText("E2E timeline purchase 0",{exact:true})).toBeVisible();
    await expect(page.getByText("E2E travel goal",{exact:true})).toBeVisible();
    await expect(page.locator(".financial-timeline .timeline-copy strong").filter({hasText:"E2E Sam"})).toBeVisible();
    await page.locator("summary").filter({hasText:"Budget recommendations"}).click();
    const recommendation=page.locator(".recommendation-row").filter({hasText:"Food & drink"});
    await expect(recommendation).toBeVisible();
    await recommendation.getByRole("button",{name:"Use suggestion"}).click();
    await expect.poll(async()=>(await readIndexedDBData(page)).budgetOverrides?.[today().slice(0,7)]?.["Food & drink"]).toBeGreaterThan(0);
  });

  test("covers net-worth assets, people balances and category budget settings", async ({ page }) => {
    await boot(page);
    await goTo(page, "Insights");
    await page.locator("summary").filter({ hasText: "Net worth & assets" }).click();
    const assetDisclosure = page.locator("details.insights-add-disclosure").filter({ has: page.locator("form.net-worth-add") });
    await expect(assetDisclosure).not.toHaveAttribute("open", "");
    await assetDisclosure.locator("summary").click();
    const assetForm = page.locator("form.net-worth-add");
    await assetForm.getByLabel("Name").fill("E2E savings account");
    await assetForm.getByLabel("Amount").fill("350");
    await assetForm.locator("select").nth(0).selectOption("asset");
    await assetForm.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByText("E2E savings account", { exact: true })).toBeVisible();

    await page.locator("summary").filter({ hasText: "People & balances" }).click();
    const peopleDisclosure = page.locator("details.insights-add-disclosure").filter({ has: page.locator("form.people-add") });
    await expect(peopleDisclosure).not.toHaveAttribute("open", "");
    await peopleDisclosure.locator("summary").click();
    const peopleForm = page.locator("form.people-add");
    await peopleForm.getByLabel("Person").fill("E2E Alex");
    await peopleForm.getByLabel("Amount").fill("42");
    await peopleForm.getByLabel("Direction").selectOption("owed");
    await peopleForm.getByRole("button", { name: "Add balance" }).click();
    await expect(page.getByText("E2E Alex", { exact: true })).toBeVisible();

    await goTo(page, "Settings");
    await page.locator("summary").filter({ hasText: "Monthly category budgets" }).click();
    await page.getByLabel("Food & drink monthly budget").fill("120");
    await expect.poll(async () => (await readIndexedDBData(page)).budgets?.["Food & drink"]).toBe(120);
  });

});
