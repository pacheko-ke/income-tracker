import assert from "node:assert/strict";
import test from "node:test";
import { buildFinancialReport } from "../src/lib/financialReport.js";

test("summarizes selected-period cash flow, debt, fees, and source KPIs", () => {
  const report = buildFinancialReport({
    currency: "KES",
    dateRangeBounds: { start: "2026-01-01", end: "2026-01-31" },
    transactions: [
      { id: "income", type: "Income", category: "Salary", name: "January pay", amount: 1000, cost: 1, date: "2026-01-01", paymentMethod: "M-Pesa" },
      { id: "credit", type: "Income", category: "Other", name: "Fuliza draw", amount: 40, date: "2026-01-02" },
      { id: "food", type: "Expense", category: "Food", name: "Groceries", amount: 100, cost: 2, date: "2026-01-03" },
      { id: "fee", type: "Expense", category: "Fees & charges", name: "Transfer fee", amount: 3, cost: 0, date: "2026-01-04" },
      { id: "send", type: "Expense", category: "Other", name: "Send money", amount: 20, cost: 1, date: "2026-01-05", isPersonTransfer: true, person: "Alice" },
      { id: "saving", type: "Investment", category: "Funds", name: "Fund contribution", amount: 100, cost: 2, date: "2026-01-06" },
      { id: "repayment", type: "Expense", category: "Other", name: "Fuliza repayment", amount: 10, cost: 0, date: "2026-01-07" },
      { id: "outside-range", type: "Income", category: "Salary", name: "Older pay", amount: 9000, date: "2025-12-31" },
    ],
    debts: [
      {
        direction: "Borrowed",
        principal: 200,
        annualInterestRate: 12,
        payments: [{ principalAmount: 50, interestAmount: 5, paymentCost: 4, date: "2026-01-08" }],
      },
      {
        direction: "Lent",
        principal: 30,
        payments: [{ principalAmount: 25, interestAmount: 0, paymentCost: 1, date: "2026-01-09" }],
      },
    ],
  });

  assert.equal(report.totalIncome, 1000);
  assert.equal(report.totalCashInflows, 1065);
  assert.equal(report.moneyOut, 194);
  assert.equal(report.investmentTotal, 100);
  assert.equal(report.totalFees, 14);
  assert.equal(report.creditDrawn, 40);
  assert.equal(report.creditRepayments, 10);
  assert.equal(report.outstandingBorrowed, 150);
  assert.equal(report.p2pCount, 1);
  assert.equal(report.topPayees.find((payee) => payee.name === "Alice")?.amount, 21);
  assert.equal(report.uniquePayees, 4);
  assert.equal(report.monthly[0].income, 1065);
  assert.equal(report.monthly[0].spending, 194);
  assert.equal(report.incomeBySource[0].name, "Salary");
  assert.equal(report.spendingByCategory.find((category) => category.name === "Debt payment costs")?.amount, 5);
  assert.equal(report.spendingByCategory.find((category) => category.name === "Transaction costs")?.amount, 3);
  assert.equal(report.title, "Financial Report for 01/01/26 – 31/01/26");
  assert.equal("reportYear" in report, false);
  assert.equal("roadmap" in report, false);
});

test("uses the selected All time filter in the report title", () => {
  const report = buildFinancialReport({
    currency: "KES",
    dateRangeBounds: { start: null, end: null },
    transactions: [{ type: "Income", category: "Salary", amount: 100, date: "2026-01-01" }],
    debts: [],
  });

  assert.equal(report.title, "Financial Report for All time");
});

test("ranks the five largest person-to-person recipients by sent amount", () => {
  const report = buildFinancialReport({
    currency: "KES",
    dateRangeBounds: { start: "2026-01-01", end: "2026-01-31" },
    transactions: [
      { type: "Expense", name: "Send", amount: 20, cost: 2, date: "2026-01-01", isPersonTransfer: true, person: "Alice" },
      { type: "Expense", name: "Send", amount: 25, date: "2026-01-02", isPersonTransfer: true, person: "Alice" },
      { type: "Expense", name: "Send", amount: 40, date: "2026-01-03", isPersonTransfer: true, person: "Bob" },
      { type: "Expense", name: "Send", amount: 30, date: "2026-01-04", isPersonTransfer: true, person: "Chris" },
      { type: "Expense", name: "Send", amount: 20, date: "2026-01-05", isPersonTransfer: true, person: "Dana" },
      { type: "Expense", name: "Send", amount: 10, date: "2026-01-06", isPersonTransfer: true, person: "Eli" },
      { type: "Expense", name: "Send", amount: 5, date: "2026-01-07", isPersonTransfer: true, person: "Fay" },
    ],
    debts: [],
  });

  assert.deepEqual(report.topP2PSends.map(({ name, amount, count }) => ({ name, amount, count })), [
    { name: "Alice", amount: 45, count: 2 },
    { name: "Bob", amount: 40, count: 1 },
    { name: "Chris", amount: 30, count: 1 },
    { name: "Dana", amount: 20, count: 1 },
    { name: "Eli", amount: 10, count: 1 },
  ]);
});
