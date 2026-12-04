import assert from "node:assert/strict";
import test from "node:test";
import { createAmortizationSchedule } from "../src/lib/amortization.js";

test("flat-rate schedule splits equal principal with fixed monthly interest", () => {
  const schedule = createAmortizationSchedule({
    principal: 1200,
    annualInterestRate: 10,
    termMonths: 12,
    maturityDate: "2027-03-31",
    method: "flat",
  });

  assert.equal(schedule.length, 12);
  assert.equal(schedule[0].date, "2026-04-30");
  assert.equal(schedule[11].date, "2027-03-31");
  assert.equal(schedule[0].principalAmount, 100);
  assert.equal(schedule[0].interestAmount, 10);
  assert.equal(schedule[0].paymentAmount, 110);
  assert.equal(schedule[11].balanceAfter, 0);
  assert.equal(schedule.reduce((sum, item) => sum + item.principalAmount, 0), 1200);
});

test("reducing-balance schedule charges interest on the remaining balance", () => {
  const schedule = createAmortizationSchedule({
    principal: 1000,
    annualInterestRate: 12,
    termMonths: 3,
    maturityDate: "2027-03-15",
    method: "reducing",
  });

  assert.equal(schedule[0].date, "2027-01-15");
  assert.equal(schedule[0].interestAmount, 10);
  assert.ok(schedule[1].interestAmount < schedule[0].interestAmount);
  assert.equal(schedule[2].balanceAfter, 0);
  assert.equal(schedule.reduce((sum, item) => sum + item.principalAmount, 0), 1000);
});

test("zero-interest schedule allocates the final cent to the last installment", () => {
  const schedule = createAmortizationSchedule({
    principal: 100,
    annualInterestRate: 0,
    termMonths: 3,
    maturityDate: "2027-03-31",
    method: "reducing",
  });

  assert.deepEqual(schedule.map((item) => item.principalAmount), [33.33, 33.33, 33.34]);
  assert.equal(schedule[2].balanceAfter, 0);
});

test("rejects invalid amortization inputs", () => {
  assert.throws(() => createAmortizationSchedule({
    principal: 100,
    annualInterestRate: -1,
    termMonths: 12,
    maturityDate: "2027-12-01",
    method: "flat",
  }), /not valid/);
});
