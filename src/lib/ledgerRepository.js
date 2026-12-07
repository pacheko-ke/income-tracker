import { supabase } from "./supabase.js";

function client() {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

function unwrap(result) {
  if (result.error) throw result.error;
  return result.data;
}

export async function loadLedger(userId) {
  const db = client();
  const [transactions, budgets, goals, holdings, debts, debtPayments, categories, recurringExpenses, profile, beneficiaries] = await Promise.all([
    db.from("transactions").select("*").eq("user_id", userId).order("transaction_date", { ascending: false }),
    db.from("budgets").select("*").eq("user_id", userId),
    db.from("goals").select("*").eq("user_id", userId),
    db.from("holdings").select("*").eq("user_id", userId),
    db.from("debts").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    db.from("debt_payments").select("*").eq("user_id", userId).order("payment_date", { ascending: false }),
    db.from("custom_categories").select("*").eq("user_id", userId).order("name"),
    db.from("recurring_expenses").select("*").eq("user_id", userId).order("due_date"),
    db.from("profiles").select("currency").eq("user_id", userId).maybeSingle(),
    db.from("beneficiaries").select("name").eq("user_id", userId).order("name"),
  ]);
  const transactionRows = unwrap(transactions);
  const budgetRows = unwrap(budgets);
  const goalRows = unwrap(goals);
  const holdingRows = unwrap(holdings);
  const debtRows = unwrap(debts);
  const debtPaymentRows = unwrap(debtPayments);
  const categoryRows = unwrap(categories);
  const recurringExpenseRows = unwrap(recurringExpenses);
  const profileRow = unwrap(profile);
  const beneficiaryRows = unwrap(beneficiaries);
  const customCategories = { Expense: [], Income: [], Investment: [] };
  const paymentsByDebtId = new Map();

  categoryRows.forEach((row) => customCategories[row.type].push(row.name));
  debtPaymentRows.forEach((row) => {
    const payments = paymentsByDebtId.get(row.debt_id) ?? [];
    payments.push({
      id: row.id,
      installmentNumber: row.installment_number === null ? null : Number(row.installment_number),
      principalAmount: Number(row.principal_amount),
      interestAmount: Number(row.interest_amount),
      paymentCost: Number(row.payment_cost ?? 0),
      paymentMethod: row.payment_method ?? "",
      reference: row.reference ?? "",
      date: row.payment_date,
      note: row.note ?? "",
    });
    paymentsByDebtId.set(row.debt_id, payments);
  });

  return {
    transactions: transactionRows.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      type: row.type,
      amount: Number(row.amount),
      cost: Number(row.cost),
      date: row.transaction_date,
      note: row.note ?? "",
      isPersonTransfer: row.is_person_transfer,
      person: row.person ?? "",
      goalId: row.goal_id ?? "",
      debtPaymentId: row.debt_payment_id ?? "",
      debtProcessingFeeDebtId: row.debt_processing_fee_debt_id ?? "",
      recurringExpenseId: row.recurring_expense_id ?? "",
      paymentMethod: row.payment_method ?? "",
      reference: row.reference ?? "",
    })),
    budgets: budgetRows.map((row) => ({
      id: row.id,
      category: row.category,
      limit: Number(row.amount_limit),
    })),
    goals: goalRows.map((row) => ({
      id: row.id,
      name: row.name,
      target: Number(row.target),
      recurringContribution: row.recurring_contribution ?? false,
      contributionAmount: row.contribution_amount === null || row.contribution_amount === undefined ? null : Number(row.contribution_amount),
      contributionFrequency: row.contribution_frequency ?? "monthly",
      archived: row.archived ?? false,
      isRegularSavings: row.is_regular_savings ?? false,
      transactionIds: transactionRows.filter((transaction) => transaction.goal_id === row.id).map((transaction) => transaction.id),
    })),
    holdings: holdingRows.map((row) => ({
      id: row.id,
      name: row.name,
      symbol: row.symbol ?? "",
      category: row.category,
      units: Number(row.units),
      costBasis: Number(row.cost_basis),
      currentValue: Number(row.current_value),
    })),
    debts: debtRows.map((row) => ({
      id: row.id,
      direction: row.direction,
      loanType: row.loan_type ?? "Personal debt",
      name: row.name,
      counterparty: row.counterparty,
      principal: Number(row.principal),
      processingFee: Number(row.processing_fee),
      originationDate: row.origination_date,
      annualInterestRate: row.annual_interest_rate === null || row.annual_interest_rate === undefined ? null : Number(row.annual_interest_rate),
      dueDate: row.due_date ?? "",
      termMonths: row.term_months === null || row.term_months === undefined ? null : Number(row.term_months),
      amortizationMethod: row.amortization_method ?? "",
      note: row.note ?? "",
      payments: paymentsByDebtId.get(row.id) ?? [],
    })),
    recurringExpenses: recurringExpenseRows.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      amount: Number(row.amount),
      frequency: row.frequency,
      dueDate: row.due_date,
      paymentMethod: row.payment_method ?? "",
      note: row.note ?? "",
      emailReminder: row.email_reminder ?? true,
    })),
    beneficiaries: beneficiaryRows.map((row) => row.name),
    customCategories,
    currency: profileRow?.currency ?? "KES",
  };
}

function transactionRow(userId, transaction) {
  return {
    id: transaction.id,
    user_id: userId,
    name: transaction.name,
    category: transaction.category,
    type: transaction.type,
    amount: transaction.amount,
    cost: transaction.cost ?? 0,
    transaction_date: transaction.date,
    note: transaction.note ?? "",
    is_person_transfer: transaction.isPersonTransfer ?? false,
    person: transaction.person ?? "",
    goal_id: transaction.goalId || null,
    debt_payment_id: transaction.debtPaymentId || null,
    debt_processing_fee_debt_id: transaction.debtProcessingFeeDebtId || null,
    recurring_expense_id: transaction.recurringExpenseId || null,
    payment_method: transaction.paymentMethod ?? "",
    reference: transaction.reference ?? "",
  };
}

export async function saveTransaction(userId, transaction) {
  return unwrap(await client().from("transactions").upsert(transactionRow(userId, transaction)));
}

export async function saveTransactions(userId, transactions) {
  return unwrap(await client().from("transactions").upsert(transactions.map((transaction) => transactionRow(userId, transaction))));
}

export async function saveBudget(userId, budget) {
  return unwrap(await client().from("budgets").upsert({
    id: budget.id,
    user_id: userId,
    category: budget.category,
    amount_limit: budget.limit,
  }));
}

export async function deleteBudget(userId, id) {
  unwrap(await client().from("budgets").delete().eq("user_id", userId).eq("id", id));
}

export async function saveGoal(goal) {
  unwrap(await client().rpc("save_goal", {
    p_id: goal.id,
    p_name: goal.name,
    p_target: goal.target,
    p_transaction_ids: goal.transactionIds,
    p_recurring_contribution: goal.recurringContribution ?? false,
    p_contribution_amount: goal.recurringContribution ? goal.contributionAmount : null,
    p_contribution_frequency: goal.contributionFrequency ?? "monthly",
    p_archived: goal.archived ?? false,
    p_is_regular_savings: goal.isRegularSavings ?? false,
  }));
}

export async function saveHolding(userId, holding) {
  return unwrap(await client().from("holdings").upsert({
    id: holding.id,
    user_id: userId,
    name: holding.name,
    symbol: holding.symbol ?? "",
    category: holding.category,
    units: holding.units,
    cost_basis: holding.costBasis,
    current_value: holding.currentValue,
  }));
}

export async function saveDebt(userId, debt) {
  return unwrap(await client().rpc("save_debt", {
    p_id: debt.id,
    p_direction: debt.direction,
    p_loan_type: debt.loanType ?? "Personal debt",
    p_name: debt.name,
    p_counterparty: debt.counterparty,
    p_principal: debt.principal,
    p_processing_fee: debt.processingFee,
    p_origination_date: debt.originationDate,
    p_annual_interest_rate: debt.annualInterestRate,
    p_due_date: debt.dueDate,
    p_term_months: debt.termMonths,
    p_amortization_method: debt.amortizationMethod,
    p_note: debt.note ?? "",
  }));
}

export async function recordDebtPayment(payment) {
  return unwrap(await client().rpc("record_debt_payment", {
    p_id: payment.id,
    p_debt_id: payment.debtId,
    p_installment_number: payment.installmentNumber,
    p_principal_amount: payment.principalAmount,
    p_interest_amount: payment.interestAmount,
    p_payment_cost: payment.paymentCost ?? 0,
    p_payment_method: payment.paymentMethod ?? "",
    p_reference: payment.reference ?? "",
    p_payment_date: payment.date,
    p_note: payment.note ?? "",
  }));
}

export async function saveRecurringExpense(userId, expense) {
  return unwrap(await client().from("recurring_expenses").upsert({
    id: expense.id,
    user_id: userId,
    name: expense.name,
    category: expense.category,
    amount: expense.amount,
    frequency: expense.frequency,
    due_date: expense.dueDate,
    payment_method: expense.paymentMethod ?? "",
    note: expense.note ?? "",
    email_reminder: expense.emailReminder ?? true,
  }));
}

export async function deleteRecurringExpense(userId, id) {
  unwrap(await client().from("recurring_expenses").delete().eq("user_id", userId).eq("id", id));
}

export async function recordRecurringExpensePayment(payment) {
  return unwrap(await client().rpc("record_recurring_expense_payment", {
    p_id: payment.id,
    p_recurring_expense_id: payment.recurringExpenseId,
    p_amount: payment.amount,
    p_payment_date: payment.date,
    p_payment_method: payment.paymentMethod ?? "",
    p_reference: payment.reference ?? "",
    p_note: payment.note ?? "",
  }));
}

export async function recordRecurringExpensePayments(payments) {
  if (!payments.length) throw new Error("At least one recurring expense payment is required.");
  const recurringExpenseId = payments[0].recurringExpenseId;
  if (payments.some((payment) => payment.recurringExpenseId !== recurringExpenseId)) {
    throw new Error("Bulk payments must belong to the same recurring expense.");
  }
  return unwrap(await client().rpc("record_recurring_expense_payments", {
    p_recurring_expense_id: recurringExpenseId,
    p_payments: payments.map((payment) => ({
      id: payment.id,
      amount: payment.amount,
      cost: payment.cost ?? 0,
      payment_date: payment.date,
      payment_method: payment.paymentMethod ?? "",
      reference: payment.reference ?? "",
      note: payment.note ?? "",
    })),
  }));
}

export async function deleteHolding(userId, id) {
  unwrap(await client().from("holdings").delete().eq("user_id", userId).eq("id", id));
}

export async function saveCategory(userId, type, name) {
  return unwrap(await client().from("custom_categories").insert({
    user_id: userId,
    type,
    name,
  }));
}

export async function saveCurrency(userId, currency) {
  return unwrap(await client().from("profiles").upsert({
    user_id: userId,
    currency,
  }));
}

export async function saveBeneficiary(userId, name) {
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Enter a beneficiary name.");
  return unwrap(await client().from("beneficiaries").upsert({
    user_id: userId,
    name: normalizedName,
  }, { onConflict: "user_id,name" }).select("name").single());
}
