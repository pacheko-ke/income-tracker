import test from "node:test";
import assert from "node:assert/strict";
import {
  canEditTransactionAmounts,
  hasTransactionAmountChanges,
  TRANSACTION_AMOUNT_EDIT_WINDOW_MS,
} from "../src/lib/transactionEditing.js";

test("allows amount and cost edits only within 24 hours of creation", () => {
  const now = Date.parse("2026-12-07T12:00:00.000Z");
  const transaction = { createdAt: new Date(now - 1).toISOString() };

  assert.equal(canEditTransactionAmounts(transaction, now), true);
  assert.equal(
    canEditTransactionAmounts({
      createdAt: new Date(now - TRANSACTION_AMOUNT_EDIT_WINDOW_MS).toISOString(),
    }, now),
    false,
  );
});

test("does not allow edits when creation time is missing, invalid, or in the future", () => {
  const now = Date.parse("2026-12-07T12:00:00.000Z");

  assert.equal(canEditTransactionAmounts({}, now), false);
  assert.equal(canEditTransactionAmounts({ createdAt: "not-a-date" }, now), false);
  assert.equal(canEditTransactionAmounts({
    createdAt: new Date(now + 1).toISOString(),
  }, now), false);
});

test("detects amount and cost changes while treating a missing cost as zero", () => {
  const existing = { amount: 100, cost: 0 };

  assert.equal(hasTransactionAmountChanges(existing, { amount: 101, cost: 0 }), true);
  assert.equal(hasTransactionAmountChanges(existing, { amount: 100, cost: 1 }), true);
  assert.equal(hasTransactionAmountChanges(
    { amount: 100, cost: undefined },
    { amount: 100, cost: 0 },
  ), false);
});
