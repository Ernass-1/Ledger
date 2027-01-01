import test from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { calculateFinancialSummary, validateLedgerBackup, mergeImportedTransactions } from "./ledgerCore.js";

test("large-ledger calculations, validation and import matching remain responsive", () => {
  const count = 60000;
  const entries = Array.from({ length: count }, (_, index) => ({
    id: "perf-" + index,
    date: "2026-06-" + String((index % 28) + 1).padStart(2, "0"),
    type: index % 4 === 0 ? "income" : "expense",
    amount: (index % 97) + 0.25,
    title: "Performance fixture " + index,
    category: index % 2 ? "Food" : "Transport",
    account: index % 2 ? "card" : "cash"
  }));
  const started = performance.now();
  const summary = calculateFinancialSummary(entries);
  const validated = validateLedgerBackup({ entries });
  const merged = mergeImportedTransactions(entries, entries.slice(0, 10000));
  const elapsed = performance.now() - started;
  assert.equal(validated.valid, true);
  assert.equal(merged.entries.length, 0);
  assert.ok(Number.isFinite(summary.total));
  assert.ok(elapsed < 8000, "60,000-record calculation and duplicate check took " + Math.round(elapsed) + "ms");
});
