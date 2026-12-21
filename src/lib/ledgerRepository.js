import { supabase } from "./supabase.js";
import {
  enqueueLedgerOperation,
  getLedgerSnapshot,
  getPendingLedgerOperationCount,
  getPendingLedgerOperations,
  isNetworkFailure,
  removePendingLedgerOperation,
  saveLedgerSnapshot,
} from "./offlineLedger.js";

function client() {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

function unwrap(result) {
  if (result.error) throw result.error;
  return result.data;
}

async function loadRemoteLedger(userId) {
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
    db.from("profiles").select("currency,report_email_enabled,report_frequency,report_last_sent_at").eq("user_id", userId).maybeSingle(),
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
      createdAt: row.created_at,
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
      carryForward: Number(row.carry_forward ?? 0),
      frequency: row.frequency,
      dueDate: row.due_date,
      paymentMethod: row.payment_method ?? "",
      note: row.note ?? "",
      emailReminder: row.email_reminder ?? true,
    })),
    beneficiaries: beneficiaryRows.map((row) => row.name),
    customCategories,
    currency: profileRow?.currency ?? "KES",
    reportEmailEnabled: profileRow?.report_email_enabled ?? false,
    reportFrequency: profileRow?.report_frequency ?? "monthly",
    reportLastSentAt: profileRow?.report_last_sent_at ?? null,
  };
}

function isOnline() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

export async function loadLedger(userId) {
  if (!isOnline()) {
    const cachedLedger = await getLedgerSnapshot(userId);
    if (!cachedLedger) throw new Error("No saved ledger is available offline.");
    return { ...cachedLedger, isOffline: true };
  }

  try {
    const ledger = await loadRemoteLedger(userId);
    try {
      await saveLedgerSnapshot(userId, ledger);
    } catch (error) {
      console.error("Could not save an offline ledger snapshot:", error);
    }
    return { ...ledger, isOffline: false };
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    const cachedLedger = await getLedgerSnapshot(userId);
    if (cachedLedger) return { ...cachedLedger, isOffline: true };
    throw error;
  }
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
    ...(transaction.createdAt ? { created_at: transaction.createdAt } : {}),
  };
}

async function executeOnlineOperation(kind, userId, payload) {
  const db = client();
  switch (kind) {
    case "saveTransaction":
      return unwrap(await db.from("transactions").upsert(transactionRow(userId, payload.transaction)));
    case "saveTransactions":
      return unwrap(await db.from("transactions").upsert(payload.transactions.map((transaction) => transactionRow(userId, transaction))));
    case "saveBudget":
      return unwrap(await db.from("budgets").upsert({
        id: payload.budget.id,
        user_id: userId,
        category: payload.budget.category,
        amount_limit: payload.budget.limit,
      }));
    case "deleteBudget":
      unwrap(await db.from("budgets").delete().eq("user_id", userId).eq("id", payload.id));
      return undefined;
    case "saveGoal": {
      const { goal } = payload;
      return unwrap(await db.rpc("save_goal", {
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
    case "saveHolding": {
      const { holding } = payload;
      return unwrap(await db.from("holdings").upsert({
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
    case "saveDebt": {
      const { debt } = payload;
      return unwrap(await db.rpc("save_debt", {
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
    case "recordDebtPayment": {
      const { payment } = payload;
      return unwrap(await db.rpc("record_debt_payment", {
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
    case "saveRecurringExpense": {
      const { expense } = payload;
      return unwrap(await db.from("recurring_expenses").upsert({
        id: expense.id,
        user_id: userId,
        name: expense.name,
        category: expense.category,
        amount: expense.amount,
        carry_forward: expense.carryForward ?? 0,
        frequency: expense.frequency,
        due_date: expense.dueDate,
        payment_method: expense.paymentMethod ?? "",
        note: expense.note ?? "",
        email_reminder: expense.emailReminder ?? true,
      }));
    }
    case "deleteRecurringExpense":
      unwrap(await db.from("recurring_expenses").delete().eq("user_id", userId).eq("id", payload.id));
      return undefined;
    case "recordRecurringExpensePayments": {
      const { payments } = payload;
      return unwrap(await db.rpc("record_recurring_expense_payments", {
        p_recurring_expense_id: payments[0].recurringExpenseId,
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
    case "deleteHolding":
      unwrap(await db.from("holdings").delete().eq("user_id", userId).eq("id", payload.id));
      return undefined;
    case "saveCategory":
      return unwrap(await db.from("custom_categories").insert({
        user_id: userId,
        type: payload.type,
        name: payload.name,
      }));
    case "saveCurrency":
      return unwrap(await db.from("profiles").upsert({ user_id: userId, currency: payload.currency }));
    case "saveReportPreferences":
      return unwrap(await db.from("profiles").upsert({
        user_id: userId,
        report_email_enabled: payload.reportEmailEnabled,
        report_frequency: payload.reportFrequency,
      }));
    case "saveBeneficiary":
      return unwrap(await db.from("beneficiaries").upsert({
        user_id: userId,
        name: payload.name,
      }, { onConflict: "user_id,name" }).select("name").single());
    default:
      throw new Error(`Unknown queued ledger operation: ${kind}`);
  }
}

async function runOrQueue(userId, kind, payload, offlineResult) {
  if (!isOnline() || await getPendingLedgerOperationCount(userId) > 0) {
    await enqueueLedgerOperation(userId, kind, payload);
    return offlineResult();
  }
  try {
    return await executeOnlineOperation(kind, userId, payload);
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    await enqueueLedgerOperation(userId, kind, payload);
    return offlineResult();
  }
}

export async function syncPendingLedgerOperations(userId) {
  if (!isOnline()) return { synced: 0, pending: await getPendingLedgerOperationCount(userId) };

  const operations = await getPendingLedgerOperations(userId);
  let synced = 0;
  for (const operation of operations) {
    try {
      await executeOnlineOperation(operation.kind, userId, operation.payload);
    } catch (error) {
      if (!(operation.kind === "saveCategory" && error?.code === "23505")) throw error;
    }
    await removePendingLedgerOperation(userId, operation.id);
    synced += 1;
  }
  return { synced, pending: await getPendingLedgerOperationCount(userId) };
}

export async function getPendingLedgerCount(userId) {
  return getPendingLedgerOperationCount(userId);
}

export function saveTransaction(userId, transaction) {
  return runOrQueue(userId, "saveTransaction", { transaction }, () => undefined);
}

export function saveTransactions(userId, transactions) {
  return runOrQueue(userId, "saveTransactions", { transactions }, () => undefined);
}

export function saveBudget(userId, budget) {
  return runOrQueue(userId, "saveBudget", { budget }, () => undefined);
}

export function deleteBudget(userId, id) {
  return runOrQueue(userId, "deleteBudget", { id }, () => undefined);
}

export function saveGoal(userId, goal) {
  return runOrQueue(userId, "saveGoal", { goal }, () => undefined);
}

export function saveHolding(userId, holding) {
  return runOrQueue(userId, "saveHolding", { holding }, () => undefined);
}

export function saveDebt(userId, debt) {
  return runOrQueue(userId, "saveDebt", { debt }, () => debt.processingFee > 0 ? crypto.randomUUID() : null);
}

export function recordDebtPayment(userId, payment) {
  return runOrQueue(userId, "recordDebtPayment", { payment }, () => (
    payment.interestAmount > 0 || payment.paymentCost > 0 ? crypto.randomUUID() : null
  ));
}

export function saveRecurringExpense(userId, expense) {
  return runOrQueue(userId, "saveRecurringExpense", { expense }, () => undefined);
}

export function deleteRecurringExpense(userId, id) {
  return runOrQueue(userId, "deleteRecurringExpense", { id }, () => undefined);
}

export function recordRecurringExpensePayments(userId, payments) {
  if (!payments.length) throw new Error("At least one recurring expense payment is required.");
  const recurringExpenseId = payments[0].recurringExpenseId;
  if (payments.some((payment) => payment.recurringExpenseId !== recurringExpenseId)) {
    throw new Error("Bulk payments must belong to the same recurring expense.");
  }
  return runOrQueue(userId, "recordRecurringExpensePayments", { payments }, () => (
    payments.length === 1 ? payments[0].id : undefined
  ));
}

export function deleteHolding(userId, id) {
  return runOrQueue(userId, "deleteHolding", { id }, () => undefined);
}

export function saveCategory(userId, type, name) {
  return runOrQueue(userId, "saveCategory", { type, name }, () => undefined);
}

export function saveCurrency(userId, currency) {
  return runOrQueue(userId, "saveCurrency", { currency }, () => undefined);
}

export function saveReportPreferences(userId, reportEmailEnabled, reportFrequency) {
  return runOrQueue(
    userId,
    "saveReportPreferences",
    { reportEmailEnabled, reportFrequency },
    () => undefined,
  );
}

export function saveBeneficiary(userId, name) {
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Enter a beneficiary name.");
  return runOrQueue(userId, "saveBeneficiary", { name: normalizedName }, () => ({ name: normalizedName }));
}
