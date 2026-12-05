import assert from "node:assert/strict";
import test from "node:test";
import { extractPayslipEntries, getPayslipPdfRows } from "../src/lib/payslipImport.js";

test("extracts gross pay, itemized deductions, and period from a payslip", () => {
  const rows = [
    { label: "Basic", amount: 30434.78 },
    { label: "Housing", amount: 4565.22 },
    { label: "GROSS PAY", amount: 35000 },
    { label: "PAYE", amount: 1853.13 },
    { label: "NSSF", amount: 2100 },
    { label: "SHIF", amount: 962.5 },
    { label: "NHDFLevyEmployee", amount: 525 },
    { label: "Salary Advance", amount: 10000 },
    { label: "HELB", amount: 2014.01 },
    { label: "ROMESI W/MONTHLY", amount: 100 },
    { label: "ROMESI SACCO LOAN - 01 (121334 BAL)", amount: 6386 },
    { label: "ROMESI SHARES (62000 BAL)", amount: 1500 },
    { label: "TOTAL DEDUCTIONS", amount: 25440.64 },
    { label: "NET PAY", amount: 9559.36 },
  ];

  const result = extractPayslipEntries(rows, "PAY SLIP - May 2026");

  assert.equal(result.period.date, "2026-05-31");
  assert.equal(result.entries[0].type, "Income");
  assert.equal(result.entries[0].amount, 35000);
  assert.equal(result.entries.find((entry) => entry.name.startsWith("ROMESI SACCO LOAN")).debtPaymentCandidate, true);
  assert.deepEqual(result.entries.slice(1).map(({ name, type, category, amount }) => ({
    name: name.split(" · ")[0],
    type,
    category,
    amount,
  })), [
    { name: "PAYE", type: "Expense", category: "Fees & charges", amount: 1853.13 },
    { name: "NSSF", type: "Investment", category: "Retirement", amount: 2100 },
    { name: "SHIF", type: "Expense", category: "Fees & charges", amount: 962.5 },
    { name: "NHDFLevyEmployee", type: "Expense", category: "Fees & charges", amount: 525 },
    { name: "Salary Advance", type: "Expense", category: "Other", amount: 10000 },
    { name: "HELB", type: "Expense", category: "Other", amount: 2014.01 },
    { name: "ROMESI W/MONTHLY", type: "Expense", category: "Other", amount: 100 },
    { name: "ROMESI SACCO LOAN - 01", type: "Expense", category: "Other", amount: 6386 },
    { name: "ROMESI SHARES", type: "Investment", category: "Stocks", amount: 1500 },
  ]);
  assert.equal(result.reconciliationDifference, 0);
});

test("reads payroll labels and amounts from PDF text rows", () => {
  const rows = getPayslipPdfRows([
    { str: "GROSS PAY", transform: [1, 0, 0, 1, 19, 573] },
    { str: "35,000.00", transform: [1, 0, 0, 1, 228, 573] },
    { str: "NET PAY", transform: [1, 0, 0, 1, 19, 420] },
    { str: "9,559.36", transform: [1, 0, 0, 1, 228, 420] },
  ]);

  assert.deepEqual(rows, [
    { label: "GROSS PAY", amount: 35000 },
    { label: "NET PAY", amount: 9559.36 },
  ]);
});

test("rejects PDFs without the required payslip totals", () => {
  assert.throws(
    () => extractPayslipEntries([{ label: "Salary", amount: 1000 }], "May 2026"),
    /Could not identify gross pay/,
  );
});
