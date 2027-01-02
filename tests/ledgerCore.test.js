import test from "node:test";
import assert from "node:assert/strict";
import { escapeSpreadsheetFormula, mergeImportedTransactions, detectSpreadsheetImportKind, validateLedgerBackup, isForecastOccurrenceRecorded, isRecurringOccurrenceRecorded, isSubscriptionOccurrenceRecorded, upsertNetWorthSnapshot, calculateFinancialSummary, calculateNetWorth } from "../src/ledgerCore.js";

test("CSV text neutralises spreadsheet formula prefixes but preserves ordinary text", () => {
  for (const prefix of ["=", "+", "-", "@", "  =", "\t+", "\r@"]) {
    assert.equal(escapeSpreadsheetFormula(prefix + "SUM(A1:A2)"), "'" + prefix + "SUM(A1:A2)");
  }
  assert.equal(escapeSpreadsheetFormula("Food & drink"), "Food & drink");
  assert.equal(escapeSpreadsheetFormula("2027-01-02"), "2027-01-02");
});

test("legacy id-less import matches an equivalent modern transaction with an ID", () => {
  const modern = { id: "modern-1", date: "2027-01-02", type: "expense", title: "Lunch", amount: 12, category: "Food", account: "card", note: "same" };
  const legacy = { date: "2027-01-02", type: "expense", title: "Lunch", amount: 12, category: "Food", account: "card", note: "same" };
  const result = mergeImportedTransactions([modern], [legacy]);
  assert.equal(result.duplicates, 1);
  assert.deepEqual(result.entries, []);
});

test("transaction-like spreadsheets with amount and type are not misclassified as balance history", () => {
  assert.equal(detectSpreadsheetImportKind({ amount: 2, type: 1, description: -1, account: -1 }), "transactions");
  assert.equal(detectSpreadsheetImportKind({ amount: 1, description: -1, type: -1, account: -1 }), "balances");
});

test("backup validation requires identifiers for editable record types", () => {
  const goal = { name: "Trip", target: 100, current: 0, deadline: "", plannedMonthly: 0, history: [] };
  assert.equal(validateLedgerBackup({ entries: [], goals: [goal] }).valid, false);
  assert.equal(validateLedgerBackup({ entries: [], goals: [{ ...goal, id: "goal-1" }] }).valid, true);
});


test("manual net-worth snapshots remain immutable when automatic daily values are upserted", () => {
  const manual = { date: "2027-01-02", value: 1200, manual: true, note: "statement checked", createdAt: "2027-01-02T10:00:00Z" };
  const rows = upsertNetWorthSnapshot([manual], { date: "2027-01-02", value: 9999, createdAt: "2027-01-02T12:00:00Z" });
  assert.deepEqual(rows, [manual]);
});

test("automatic net-worth snapshots update when no manual snapshot exists", () => {
  const previous = { date: "2027-01-02", value: 100 };
  const next = { date: "2027-01-02", value: 150 };
  assert.deepEqual(upsertNetWorthSnapshot([previous], next), [next]);
});

test("forecast occurrence matching uses stable recurring and subscription IDs only", () => {
  const existing = [
    { id: "tx-a", date: "2027-01-05", type: "expense", title: "Phone", amount: 10, recurringId: "r1", scheduledDate: "2027-01-05" },
    { id: "tx-b", date: "2027-01-05", type: "expense", title: "Phone", amount: 10, subscriptionId: "s1", scheduledDate: "2027-01-05" }
  ];
  assert.equal(isForecastOccurrenceRecorded(existing, "recurring", "r1", "2027-01-05"), true);
  assert.equal(isForecastOccurrenceRecorded(existing, "subscription", "s1", "2027-01-05"), true);
  assert.equal(isForecastOccurrenceRecorded(existing, "recurring", "r2", "2027-01-05"), false);
  assert.equal(isRecurringOccurrenceRecorded(existing, { title: "Phone", amount: 10 }, "2027-01-05", "r2"), false);
  assert.equal(isSubscriptionOccurrenceRecorded(existing, { name: "Phone", amount: 10 }, "2027-01-05", "s2"), false);
});

test("overlapping forecast items with similar details are retained unless IDs match", () => {
  const entries = [{ id: "recorded", date: "2027-01-05", title: "Rent", amount: 500, type: "expense", recurringId: "schedule-1", scheduledDate: "2027-01-05" }];
  assert.equal(isForecastOccurrenceRecorded(entries, "recurring", "schedule-1", "2027-01-05"), true);
  assert.equal(isForecastOccurrenceRecorded(entries, "recurring", "schedule-2", "2027-01-05"), false);
});

test("net-worth calculation reconciles assets, liabilities and open people balances", () => {
  assert.equal(calculateNetWorth({
    cardBalance: 100, cashBalance: 50,
    assets: [{ amount: 300 }], liabilities: [{ amount: 80 }],
    peopleBalances: [{ direction: "owed", remaining: 40 }, { direction: "owe", remaining: 10 }, { direction: "owed", remaining: 99, status: "settled" }]
  }), 400);
});

test("financial summary ignores future-dated entries when an as-of date is supplied", () => {
  const entries = [
    { date: "2027-01-01", type: "income", amount: 100, account: "card" },
    { date: "2027-01-03", type: "expense", amount: 25, account: "card" }
  ];
  assert.equal(calculateFinancialSummary(entries, "2027-01-02").total, 100);
});

test("financial summary handles 10k and 50k transaction datasets within a generous performance budget", () => {
  const makeEntries = count => Array.from({ length: count }, (_, index) => ({
    id: "perf-" + index, date: "2027-01-01", type: index % 4 === 0 ? "income" : "expense",
    amount: (index % 100) + 1, account: index % 2 ? "card" : "cash"
  }));
  for (const count of [10000, 50000]) {
    const entries = makeEntries(count);
    const started = performance.now();
    const result = calculateFinancialSummary(entries, "2027-01-31");
    const elapsed = performance.now() - started;
    assert.ok(Number.isFinite(result.total));
    assert.ok(elapsed < 2500, count + " transactions took " + elapsed.toFixed(1) + "ms");
  }
});
