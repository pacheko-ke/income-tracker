function toCents(amount) {
  return Math.round(amount * 100);
}

export function getBudgetWarning(transaction, transactions, budgets, date = new Date()) {
  if (transaction.type !== "Expense") return null;

  const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  if (typeof transaction.date !== "string" || !transaction.date.startsWith(monthKey)) return null;

  const budget = budgets.find((item) => item.category === transaction.category);
  if (!budget) return null;

  const otherSpendCents = transactions
    .filter((item) =>
      item.id !== transaction.id
      && item.type === "Expense"
      && item.category === transaction.category
      && item.date.startsWith(monthKey),
    )
    .reduce((sum, item) => sum + toCents(item.amount), 0);
  const existing = transactions.find((item) => item.id === transaction.id);
  const previousSpendCents = otherSpendCents
    + (existing?.type === "Expense"
      && existing.category === transaction.category
      && existing.date.startsWith(monthKey)
      ? toCents(existing.amount)
      : 0);
  const nextSpendCents = otherSpendCents + toCents(transaction.amount);
  const limitCents = toCents(budget.limit);
  const percent = Math.round((nextSpendCents / limitCents) * 100);

  if (previousSpendCents <= limitCents && nextSpendCents > limitCents) {
    return { status: "exceeded", category: transaction.category, spent: nextSpendCents / 100, limit: limitCents / 100, percent };
  }
  if (previousSpendCents < limitCents && nextSpendCents >= limitCents) {
    return { status: "reached", category: transaction.category, spent: nextSpendCents / 100, limit: limitCents / 100, percent };
  }
  if (previousSpendCents < Math.ceil(limitCents * 0.8) && nextSpendCents >= Math.ceil(limitCents * 0.8)) {
    return { status: "approaching", category: transaction.category, spent: nextSpendCents / 100, limit: limitCents / 100, percent };
  }
  return null;
}
