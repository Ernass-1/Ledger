import test from "node:test";
import assert from "node:assert/strict";
import { escapeSpreadsheetFormula, mergeImportedTransactions, detectSpreadsheetImportKind, validateLedgerBackup } from "../src/ledgerCore.js";

test("CSV text neutralises spreadsheet formula prefixes but preserves ordinary text", () => {
  for (const prefix of ["=", "+", "-", "@", "  =", "\\t+", "\\r@"]) {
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
