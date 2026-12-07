import { formatDate, isDateWithinRange } from "./dateRanges.js";

const CREDIT_PATTERN = /\b(?:fuliza|overdraft|m-shwari|mobile loan|payday loan)\b/i;
const FEE_CATEGORY = "Fees & charges";

function sum(items, amountOf) {
  return items.reduce((total, item) => total + amountOf(item), 0);
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function groupBy(items, keyOf, amountOf) {
  const groups = new Map();
  items.forEach((item) => {
    const key = keyOf(item) || "Unspecified";
    const group = groups.get(key) ?? { name: key, amount: 0, count: 0 };
    group.amount += amountOf(item);
    group.count += 1;
    groups.set(key, group);
  });
  return [...groups.values()]
    .map((group) => ({ ...group, amount: roundMoney(group.amount) }))
    .sort((left, right) => right.amount - left.amount);
}

function monthIndex(value) {
  return Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1;
}

function monthKey(index) {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

function buildMonthlyBuckets(transactions, debtPayments, periodStart, periodEnd) {
  if (!periodStart || !periodEnd || periodStart > periodEnd) return [];
  const start = monthIndex(periodStart);
  const end = monthIndex(periodEnd);
  const monthCount = end - start + 1;
  const granularity = monthCount > 36 ? "year" : monthCount > 12 ? "quarter" : "month";
  function getKey(index) {
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    if (granularity === "year") return String(year);
    if (granularity === "quarter") return `${year}-Q${Math.floor((month - 1) / 3) + 1}`;
    return String(index);
  }
  const buckets = new Map();
  for (let index = start; index <= end; index += 1) {
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    const key = getKey(index);
    const label = granularity === "year"
      ? String(year)
      : granularity === "quarter"
        ? `Q${Math.floor((month - 1) / 3) + 1} ${year}`
        : `${new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: "short" })} ${year}`;
    if (!buckets.has(key)) buckets.set(key, { key, label, income: 0, spending: 0, investments: 0 });
  }

  function getBucket(date) {
    const index = monthIndex(date);
    return buckets.get(getKey(index));
  }

  transactions.forEach((transaction) => {
    const bucket = getBucket(transaction.date);
    if (!bucket) return;
    if (transaction.type === "Income") bucket.income += transaction.amount;
    if (transaction.type === "Expense") bucket.spending += transaction.amount + (transaction.cost ?? 0);
    if (transaction.type === "Investment") bucket.investments += transaction.amount;
    if (transaction.type !== "Expense") bucket.spending += transaction.cost ?? 0;
  });
  debtPayments.forEach(({ debt, payment }) => {
    const bucket = getBucket(payment.date);
    if (!bucket) return;
    if (debt.direction === "Borrowed") bucket.spending += payment.principalAmount;
    else bucket.income += payment.principalAmount;
    bucket.spending += payment.paymentCost ?? 0;
  });

  return [...buckets.values()].map((bucket) => ({
    ...bucket,
    income: roundMoney(bucket.income),
    spending: roundMoney(bucket.spending),
    investments: roundMoney(bucket.investments),
    net: roundMoney(bucket.income - bucket.spending - bucket.investments),
  }));
}

export function buildFinancialReport({
  transactions,
  debts,
  currency,
  dateRangeBounds,
  reportYear = new Date().getFullYear() + 1,
}) {
  const reportTransactions = transactions.filter((transaction) =>
    isDateWithinRange(transaction.date, dateRangeBounds),
  );
  const periodDebtPayments = debts.flatMap((debt) =>
    (debt.payments ?? [])
      .filter((payment) => isDateWithinRange(payment.date, dateRangeBounds))
      .map((payment) => ({ debt, payment })),
  );
  const observedDates = [
    ...reportTransactions.map((transaction) => transaction.date),
    ...periodDebtPayments.map(({ payment }) => payment.date),
  ].sort();
  const periodStart = dateRangeBounds.start || observedDates[0] || null;
  const periodEnd = dateRangeBounds.end || observedDates[observedDates.length - 1] || null;
  const periodLabel = periodStart && periodEnd
    ? `from ${formatDate(periodStart)} to ${formatDate(periodEnd)}`
    : periodStart
      ? `from ${formatDate(periodStart)} onward`
      : periodEnd
        ? `through ${formatDate(periodEnd)}`
        : "No recorded transactions";

  const incomeTransactions = reportTransactions.filter((transaction) => transaction.type === "Income");
  const expenseTransactions = reportTransactions.filter((transaction) => transaction.type === "Expense");
  const investmentTransactions = reportTransactions.filter((transaction) => transaction.type === "Investment");
  const borrowedPayments = periodDebtPayments.filter(({ debt }) => debt.direction === "Borrowed");
  const lentPayments = periodDebtPayments.filter(({ debt }) => debt.direction === "Lent");
  const creditTransactions = reportTransactions.filter((transaction) =>
    CREDIT_PATTERN.test([
      transaction.name,
      transaction.category,
      transaction.note,
      transaction.paymentMethod,
      transaction.reference,
    ].join(" ")),
  );
  const creditIncomeTransactions = creditTransactions.filter((transaction) => transaction.type === "Income");
  const creditIncomeSet = new Set(creditIncomeTransactions);
  const creditDrawn = roundMoney(sum(creditIncomeTransactions, (transaction) => transaction.amount));
  const creditRepayments = roundMoney(sum(
    creditTransactions.filter((transaction) => transaction.type === "Expense"),
    (transaction) => transaction.amount + (transaction.cost ?? 0),
  ));
  const incomeTransactionsForAnalysis = incomeTransactions.filter((transaction) => !creditIncomeSet.has(transaction));
  const incomeFromTransactions = sum(incomeTransactionsForAnalysis, (transaction) => transaction.amount);
  const lentPrincipalReceived = sum(lentPayments, ({ payment }) => payment.principalAmount);
  const transactionCosts = sum(reportTransactions, (transaction) => transaction.cost ?? 0);
  const expensesFromTransactions = sum(expenseTransactions, (transaction) => transaction.amount + (transaction.cost ?? 0));
  const nonExpenseTransactionCosts = sum(
    [...incomeTransactions, ...investmentTransactions],
    (transaction) => transaction.cost ?? 0,
  );
  const borrowedPrincipalRepaid = sum(borrowedPayments, ({ payment }) => payment.principalAmount);
  const debtPaymentCosts = sum(periodDebtPayments, ({ payment }) => payment.paymentCost ?? 0);
  const totalIncome = roundMoney(incomeFromTransactions);
  const totalCashInflows = roundMoney(totalIncome + creditDrawn + lentPrincipalReceived);
  const totalFees = roundMoney(
    transactionCosts
      + debtPaymentCosts
      + sum(expenseTransactions.filter((transaction) => transaction.category === FEE_CATEGORY), (transaction) => transaction.amount),
  );
  const moneyOut = roundMoney(expensesFromTransactions + borrowedPrincipalRepaid + debtPaymentCosts + nonExpenseTransactionCosts);
  const investmentTotal = roundMoney(sum(investmentTransactions, (transaction) => transaction.amount));
  const netAfterInvesting = roundMoney(totalCashInflows - moneyOut - investmentTotal);
  const monthCount = periodStart && periodEnd && periodStart <= periodEnd
    ? monthIndex(periodEnd) - monthIndex(periodStart) + 1
    : 1;
  const averageMonthlyIncome = roundMoney(totalIncome / monthCount);
  const averageMonthlySpending = roundMoney(moneyOut / monthCount);
  const incomeBySource = groupBy(incomeTransactionsForAnalysis, (transaction) => transaction.category, (transaction) => transaction.amount);
  const totalExpenseTransactions = expenseTransactions.filter((transaction) => transaction.category !== FEE_CATEGORY);
  const spendingByCategory = groupBy(
    [...expenseTransactions, ...borrowedPayments.map(({ payment }) => ({
      category: "Loan principal repayments",
      amount: payment.principalAmount,
      cost: 0,
    })), ...periodDebtPayments.map(({ payment }) => ({
      category: "Debt payment costs",
      amount: payment.paymentCost ?? 0,
      cost: 0,
    })).filter((item) => item.amount > 0), ...(nonExpenseTransactionCosts > 0 ? [{
      category: "Transaction costs",
      amount: nonExpenseTransactionCosts,
      cost: 0,
    }] : [])],
    (item) => item.category,
    (item) => item.amount + (item.cost ?? 0),
  );
  const payeeGroups = groupBy(
    expenseTransactions,
    (transaction) => transaction.isPersonTransfer && transaction.person?.trim()
      ? transaction.person.trim()
      : transaction.name,
    (transaction) => transaction.amount + (transaction.cost ?? 0),
  );
  const topPayees = payeeGroups.slice(0, 8);
  const paymentMethods = groupBy(
    reportTransactions,
    (transaction) => transaction.paymentMethod?.trim() || "Not specified",
    (transaction) => transaction.amount,
  );
  const incomeShare = incomeBySource[0]?.amount && totalIncome > 0
    ? incomeBySource[0].amount / totalIncome
    : 0;
  const smallPayments = totalExpenseTransactions.filter((transaction) => transaction.amount + (transaction.cost ?? 0) <= 100).length;
  const smallPaymentShare = totalExpenseTransactions.length
    ? smallPayments / totalExpenseTransactions.length
    : 0;
  const p2pTransactions = expenseTransactions.filter((transaction) => transaction.isPersonTransfer);
  const highInterestDebt = debts
    .filter((debt) => debt.direction === "Borrowed")
    .sort((left, right) => (right.annualInterestRate ?? 0) - (left.annualInterestRate ?? 0))[0];
  const outstandingBorrowed = roundMoney(sum(
    debts.filter((debt) => debt.direction === "Borrowed"),
    (debt) => Math.max(0, debt.principal - sum(debt.payments ?? [], (payment) => payment.principalAmount)),
  ));
  const monthly = buildMonthlyBuckets(reportTransactions, periodDebtPayments, periodStart, periodEnd);
  const sourceSharePercent = Math.round(incomeShare * 100);
  const findings = [];

  if (totalCashInflows === 0 && moneyOut === 0) {
    findings.push("No income or spending was recorded in the selected timeline.");
  } else if (netAfterInvesting < 0) {
    findings.push(`Recorded cash outflows exceeded inflows after investments by ${Math.abs(netAfterInvesting).toLocaleString()} ${currency}.`);
  } else {
    findings.push(`Recorded cash inflows exceeded spending and investments by ${netAfterInvesting.toLocaleString()} ${currency}.`);
  }
  if (incomeBySource.length && sourceSharePercent >= 50) {
    findings.push(`${incomeBySource[0].name} supplied ${sourceSharePercent}% of recorded income, making it the largest income source.`);
  }
  if (creditDrawn > 0 || creditRepayments > 0) {
    findings.push(`Transactions tagged as Fuliza or similar credit show ${creditDrawn.toLocaleString()} ${currency} drawn and ${creditRepayments.toLocaleString()} ${currency} repaid.`);
  } else {
    findings.push("No Fuliza or overdraft activity was explicitly tagged in the selected transactions.");
  }
  if (investmentTotal > 0) {
    findings.push(`${investmentTotal.toLocaleString()} ${currency} was recorded as investment or goal contributions.`);
  } else if (totalIncome > 0) {
    findings.push("No investment or goal contributions were recorded in this timeline.");
  }

  const recommendations = [];
  if (averageMonthlyIncome > 0) {
    recommendations.push(`Set a working monthly budget around ${averageMonthlyIncome.toLocaleString()} ${currency}, based on the average recorded income across the selected calendar months.`);
    recommendations.push(`Consider automating a 10% savings target of about ${(averageMonthlyIncome * 0.1).toLocaleString()} ${currency} per month when cash flow allows.`);
  } else {
    recommendations.push("Record income consistently before setting a reliable monthly spending or savings target.");
  }
  if (averageMonthlySpending > 0) {
    recommendations.push(`Build a separate cash reserve toward one month of recorded outflows (${averageMonthlySpending.toLocaleString()} ${currency}), then work toward three months.`);
  }
  if (creditDrawn > 0) {
    recommendations.push("Reduce reliance on tagged short-term credit; review each draw and repayment and set a realistic monthly reduction target.");
  }
  if (totalFees > 0) {
    recommendations.push(`Review payment fees of ${totalFees.toLocaleString()} ${currency}; batch frequent small transfers where practical and confirm recurring charges are wanted.`);
  }
  if (smallPaymentShare >= 0.5 && totalExpenseTransactions.length > 0) {
    recommendations.push(`${Math.round(smallPaymentShare * 100)}% of non-fee expense entries were ${currency} 100 or less. Consider a weekly allowance for repeat small payments.`);
  }
  if (incomeShare >= 0.5 && incomeBySource.length > 1) {
    recommendations.push(`Review continuity plans for ${incomeBySource[0].name}, which accounts for ${sourceSharePercent}% of recorded income.`);
  }
  if (outstandingBorrowed > 0) {
    recommendations.push(highInterestDebt?.annualInterestRate > 0
      ? `Track the remaining ${outstandingBorrowed.toLocaleString()} ${currency} borrowed balance and prioritize extra repayments toward the highest-rate loan (${highInterestDebt.annualInterestRate}% annual).`
      : `Track the remaining ${outstandingBorrowed.toLocaleString()} ${currency} borrowed balance and keep its repayment schedule visible.`);
  }
  if (!recommendations.length) recommendations.push("Add a few months of transactions to generate tailored cash-flow recommendations.");

  const mpesaTracked = reportTransactions.some((transaction) =>
    /m-?pesa/i.test(`${transaction.paymentMethod ?? ""} ${transaction.name ?? ""}`),
  );
  const periodLabelForTitle = periodStart && periodEnd
    ? `${formatDate(periodStart)} – ${formatDate(periodEnd)}`
    : periodLabel;
  const roadmap = [
    { targetDate: `Mar ${reportYear}`, milestone: "Start a separate cash buffer", measure: `${roundMoney(averageMonthlySpending * 0.25).toLocaleString()} ${currency} saved` },
    { targetDate: `Jun ${reportYear}`, milestone: "Reach one month of outflows", measure: `${averageMonthlySpending.toLocaleString()} ${currency} reserve` },
    { targetDate: `Sep ${reportYear}`, milestone: "Work toward three months of outflows", measure: `${roundMoney(averageMonthlySpending * 3).toLocaleString()} ${currency} reserve` },
    { targetDate: "All year", milestone: "Build an automatic savings habit", measure: `Aim for 10% of income (about ${roundMoney(averageMonthlyIncome * 0.1).toLocaleString()} ${currency}/month)` },
  ];
  if (outstandingBorrowed > 0) {
    roadmap.push({
      targetDate: `Dec ${reportYear}`,
      milestone: "Review and reduce borrowed balances",
      measure: `${outstandingBorrowed.toLocaleString()} ${currency} outstanding at report time`,
    });
  }

  return {
    title: `${mpesaTracked ? "M-Pesa Statement Analysis" : "Personal Finance Analysis"} & ${reportYear} Financial Plan`,
    periodLabel,
    periodLabelForTitle,
    reportYear,
    currency,
    transactionCount: reportTransactions.length + periodDebtPayments.length,
    totalIncome,
    totalCashInflows,
    moneyOut,
    creditDrawn,
    creditRepayments,
    hasCreditTags: creditTransactions.length > 0,
    averageMonthlyIncome,
    averageMonthlySpending,
    investmentTotal,
    netAfterInvesting,
    totalFees,
    transactionCosts: roundMoney(transactionCosts),
    borrowedPrincipalRepaid: roundMoney(borrowedPrincipalRepaid),
    lentPrincipalReceived: roundMoney(lentPrincipalReceived),
    outstandingBorrowed,
    incomeBySource,
    spendingByCategory,
    topPayees,
    paymentMethods,
    monthly,
    findings,
    recommendations,
    roadmap,
    p2pCount: p2pTransactions.length,
    p2pAmount: roundMoney(sum(p2pTransactions, (transaction) => transaction.amount)),
    uniquePayees: payeeGroups.length,
    smallPayments,
    smallPaymentShare,
    expenseCount: totalExpenseTransactions.length,
    averageExpense: totalExpenseTransactions.length
      ? roundMoney(sum(totalExpenseTransactions, (transaction) => transaction.amount + (transaction.cost ?? 0)) / totalExpenseTransactions.length)
      : 0,
    creditLabel: mpesaTracked ? "Fuliza / overdraft draws" : "Tagged short-term credit draws",
  };
}
