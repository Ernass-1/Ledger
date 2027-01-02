import { test, expect } from "@playwright/test";

test("cloud backup confirmation traps focus, supports Escape, and awaits cloud restore", async ({ page }) => {
  await page.goto("http://127.0.0.1:4174/Ledger/cloud-dialog-test.html");
  await expect(page.getByRole("heading", { name: "Cloud backups" })).toBeVisible();
  const restoreTrigger = page.getByRole("button", { name: "Restore" });
  await expect(restoreTrigger).toBeVisible();
  await restoreTrigger.click();
  const dialog = page.getByRole("dialog", { name: "Restore cloud backup?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-describedby", "cloud-confirm-copy");
  await expect(dialog.getByRole("button", { name: "Close confirmation" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Restore backup" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(restoreTrigger).toBeFocused();

  await restoreTrigger.click();
  await dialog.getByRole("button", { name: "Restore backup" }).click();
  await expect(page.getByText("Cloud backup restored to this device.")).toBeVisible();
  expect(await page.evaluate(() => window.cloudTestState.restored)).toBe(true);
});

test("cloud delete confirmation has an accessible description and Escape dismissal", async ({ page }) => {
  await page.goto("http://127.0.0.1:4174/Ledger/cloud-dialog-test.html");
  const trigger = page.getByRole("button", { name: "Delete backup" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Delete cloud backup?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-describedby", "cloud-confirm-copy");
  await expect(dialog.getByRole("button", { name: "Close confirmation" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
