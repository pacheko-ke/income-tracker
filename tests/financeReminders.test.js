import assert from "node:assert/strict";
import test from "node:test";
import { getNextUnpaidInstallment } from "../src/lib/financeReminders.js";

const debt = {
  principal: 1000,
  annualInterestRate: 0,
  termMonths: 2,
  dueDate: "2027-01-15",
  amortizationMethod: "reducing",
};

test("finds the first unpaid scheduled installment", () => {
  const installment = getNextUnpaidInstallment({ ...debt, payments: [] });

  assert.equal(installment.installmentNumber, 1);
  assert.equal(installment.date, "2026-12-15");
});

test("skips installments paid in full but keeps partially paid installments due", () => {
  const schedule = getNextUnpaidInstallment({
    ...debt,
    payments: [{ installmentNumber: 1, principalAmount: 500, interestAmount: 0 }],
  });
  const partial = getNextUnpaidInstallment({
    ...debt,
    payments: [{ installmentNumber: 1, principalAmount: 100, interestAmount: 0 }],
  });

  assert.equal(schedule.installmentNumber, 2);
  assert.equal(partial.installmentNumber, 1);
});

test("does not create a scheduled reminder for loans without valid schedules", () => {
  assert.equal(getNextUnpaidInstallment({ ...debt, termMonths: null }), null);
});
