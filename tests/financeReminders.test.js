import assert from "node:assert/strict";
import test from "node:test";
import {
  allocateScheduledLoanPayment,
  getInstallmentForDate,
  getNextUnpaidInstallment,
} from "../src/lib/financeReminders.js";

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

test("finds the scheduled installment for a payslip month and subtracts partial payments", () => {
  const installment = getInstallmentForDate({
    ...debt,
    payments: [{ installmentNumber: 1, principalAmount: 125, interestAmount: 0 }],
  }, "2026-12-31");

  assert.equal(installment.installmentNumber, 1);
  assert.equal(installment.date, "2026-12-15");
  assert.equal(installment.principalAmount, 375);
  assert.equal(installment.paymentAmount, 375);
});

test("returns no payslip installment when the loan has no scheduled payment that month", () => {
  assert.equal(getInstallmentForDate({ ...debt, payments: [] }, "2027-02-28"), null);
});

test("allocates a payslip deduction to scheduled interest before principal", () => {
  const interestBearingDebt = {
    ...debt,
    principal: 1200,
    annualInterestRate: 12,
    termMonths: 12,
  };
  const installment = getNextUnpaidInstallment({ ...interestBearingDebt, payments: [] });
  const allocation = allocateScheduledLoanPayment(
    { ...interestBearingDebt, payments: [] },
    installment.date,
    installment.interestAmount + 1,
  );

  assert.equal(allocation.interestAmount, installment.interestAmount);
  assert.equal(allocation.principalAmount, 1);
});

test("rejects zero and over-balance payslip loan deductions", () => {
  const scheduledInstallment = getNextUnpaidInstallment({ ...debt, payments: [] });

  assert.match(allocateScheduledLoanPayment({ ...debt, payments: [] }, scheduledInstallment.date, 0).error, /greater than zero/);
  assert.match(allocateScheduledLoanPayment({ ...debt, payments: [] }, scheduledInstallment.date, debt.principal + 1).error, /remaining principal/);
});
