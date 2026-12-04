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
  const [transactions, budgets, goals, holdings, debts, debtPayments, categories, profile] = await Promise.all([
    db.from("transactions").select("*").eq("user_id", userId).order("transaction_date", { ascending: false }),
    db.from("budgets").select("*").eq("user_id", userId),
    db.from("goals").select("*").eq("user_id", userId),
    db.from("holdings").select("*").eq("user_id", userId),
    db.from("debts").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    db.from("debt_payments").select("*").eq("user_id", userId).order("payment_date", { ascending: false }),
    db.from("custom_categories").select("*").eq("user_id", userId).order("name"),
    db.from("profiles").select("currency").eq("user_id", userId).maybeSingle(),
  ]);
  const transactionRows = unwrap(transactions);
  const budgetRows = unwrap(budgets);
  const goalRows = unwrap(goals);
  const holdingRows = unwrap(holdings);
  const debtRows = unwrap(debts);
  const debtPaymentRows = unwrap(debtPayments);
  const categoryRows = unwrap(categories);
  const profileRow = unwrap(profile);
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
    customCategories,
    currency: profileRow?.currency ?? "KES",
  };
}

export async function saveTransaction(userId, transaction) {
  return unwrap(await client().from("transactions").upsert({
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
  }));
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
  }));
}

export async function deleteGoal(userId, id) {
  unwrap(await client().from("goals").delete().eq("user_id", userId).eq("id", id));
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
    p_payment_date: payment.date,
    p_note: payment.note ?? "",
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
