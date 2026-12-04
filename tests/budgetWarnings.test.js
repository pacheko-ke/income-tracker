import assert from "node:assert/strict";
import test from "node:test";
import { getBudgetWarning } from "../src/lib/budgetWarnings.js";

const now = new Date(2026, 11, 4);
const budgets = [{ category: "Food", limit: 100 }];

test("warns when a new expense reaches 80 percent of its monthly budget", () => {
  const warning = getBudgetWarning(
    { id: "new", category: "Food", type: "Expense", amount: 80, date: "2026-12-04" },
    [],
    budgets,
    now,
  );

  assert.equal(warning.status, "approaching");
  assert.equal(warning.percent, 80);
});

test("warns when an expense reaches or exceeds the budget limit", () => {
  const reached = getBudgetWarning(
    { id: "new", category: "Food", type: "Expense", amount: 100, date: "2026-12-04" },
    [],
    budgets,
    now,
  );
  const exceeded = getBudgetWarning(
    { id: "new", category: "Food", type: "Expense", amount: 101, date: "2026-12-04" },
    [],
    budgets,
    now,
  );

  assert.equal(reached.status, "reached");
  assert.equal(exceeded.status, "exceeded");
});

test("accounts for the transaction being edited when checking the threshold", () => {
  const existing = { id: "edit", category: "Food", type: "Expense", amount: 70, date: "2026-12-01" };
  const warning = getBudgetWarning(
    { ...existing, amount: 85 },
    [existing],
    budgets,
    now,
  );

  assert.equal(warning.status, "approaching");
  assert.equal(warning.spent, 85);
});

test("does not repeat a warning when the budget was already near or over its limit", () => {
  const nearLimit = { id: "existing-near", category: "Food", type: "Expense", amount: 85, date: "2026-12-01" };
  const exceeded = { id: "existing-over", category: "Food", type: "Expense", amount: 105, date: "2026-12-02" };

  assert.equal(getBudgetWarning(
    { id: "new", category: "Food", type: "Expense", amount: 1, date: "2026-12-04" },
    [nearLimit],
    budgets,
    now,
  ), null);
  assert.equal(getBudgetWarning(
    { id: "new", category: "Food", type: "Expense", amount: 1, date: "2026-12-04" },
    [exceeded],
    budgets,
    now,
  ), null);
});

test("does not warn for income, other months, or expenses below the threshold", () => {
  assert.equal(getBudgetWarning(
    { id: "income", category: "Food", type: "Income", amount: 1000, date: "2026-12-04" },
    [],
    budgets,
    now,
  ), null);
  assert.equal(getBudgetWarning(
    { id: "old", category: "Food", type: "Expense", amount: 90, date: "2026-11-30" },
    [],
    budgets,
    now,
  ), null);
  assert.equal(getBudgetWarning(
    { id: "new", category: "Food", type: "Expense", amount: 79.99, date: "2026-12-04" },
    [],
    budgets,
    now,
  ), null);
});
