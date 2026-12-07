import assert from "node:assert/strict";
import test from "node:test";
import { addRecurrenceDate, splitRecurringAmount } from "../src/lib/recurringExpenses.js";

test("advances weekly and monthly due dates", () => {
  assert.equal(addRecurrenceDate("2026-12-05", "weekly"), "2026-12-12");
  assert.equal(addRecurrenceDate("2026-01-15", "monthly"), "2026-02-15");
});

test("keeps end-of-month schedules at month end", () => {
  assert.equal(addRecurrenceDate("2027-01-31", "monthly"), "2027-02-28");
  assert.equal(addRecurrenceDate("2027-02-28", "monthly"), "2027-03-31");
  assert.equal(addRecurrenceDate("2028-02-29", "yearly"), "2029-02-28");
});

test("rejects invalid due dates and frequencies", () => {
  assert.throws(() => addRecurrenceDate("not-a-date", "monthly"));
  assert.throws(() => addRecurrenceDate("2027-02-30", "monthly"));
  assert.throws(() => addRecurrenceDate("2026-12-05", "daily"));
});

test("splits bulk recurring payments across their scheduled dates", () => {
  assert.deepEqual(
    splitRecurringAmount(600, 300, "2026-12-07", "monthly"),
    [
      { amount: 300, date: "2026-12-07" },
      { amount: 300, date: "2027-01-07" },
    ],
  );
});

test("allocates a partial final payment and preserves month-end dates", () => {
  assert.deepEqual(
    splitRecurringAmount(650, 300, "2027-01-31", "monthly"),
    [
      { amount: 300, date: "2027-01-31" },
      { amount: 300, date: "2027-02-28" },
      { amount: 50, date: "2027-03-31" },
    ],
  );
});
