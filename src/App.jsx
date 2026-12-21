import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  BarChart3,
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  CarFront,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Coffee,
  Download,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Heart,
  HeartPulse,
  House,
  Mail,
  MoreHorizontal,
  Moon,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  Trash2,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase.js";
import { createAmortizationSchedule } from "./lib/amortization.js";
import { allocateScheduledLoanPayment, getInstallmentForDate, getNextUnpaidInstallment } from "./lib/financeReminders.js";
import {
  formatDate,
  formatDateRangeLabel,
  getDateRangeBounds,
  getDefaultDateRange,
  isDateWithinRange,
} from "./lib/dateRanges.js";
import {
  addRecurrenceDate,
  allocateCostAcrossPayments,
  splitRecurringAmount,
} from "./lib/recurringExpenses.js";
import {
  canEditTransactionAmounts,
  hasTransactionAmountChanges,
} from "./lib/transactionEditing.js";
import { getBudgetWarning } from "./lib/budgetWarnings.js";
import FinancialReport from "./FinancialReport.jsx";
import {
  deleteBudget as deleteBudgetRecord,
  deleteHolding as deleteHoldingRecord,
  loadLedger,
  saveBudget as saveBudgetRecord,
  saveBeneficiary as saveBeneficiaryRecord,
  saveCategory as saveCategoryRecord,
  saveDebt as saveDebtRecord,
  saveGoal as saveGoalRecord,
  saveHolding as saveHoldingRecord,
  saveTransaction as saveTransactionRecord,
  saveRecurringExpense as saveRecurringExpenseRecord,
  deleteRecurringExpense as deleteRecurringExpenseRecord,
  recordRecurringExpensePayments as recordRecurringExpensePaymentsRecord,
  recordDebtPayment as recordDebtPaymentRecord,
  saveTransactions as saveTransactionsRecord,
  saveReportPreferences as saveReportPreferencesRecord,
  getPendingLedgerCount,
  syncPendingLedgerOperations,
} from "./lib/ledgerRepository.js";
import { saveLedgerSnapshot } from "./lib/offlineLedger.js";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const CATEGORIES = {
  Expense: ["Food & drink", "Transport", "Shopping", "Housing", "Health", "Entertainment", "Fees & charges", "Other"],
  Income: ["Salary", "Freelance", "Business", "Gift", "Other"],
  Investment: ["Stocks", "Funds", "Crypto", "Retirement", "Other"],
};

const CATEGORY_COLORS = {
  "Food & drink": "#f0a66d",
  Transport: "#7d9dce",
  Shopping: "#a68bd1",
  Housing: "#70aaa0",
  Health: "#dc8290",
  Entertainment: "#e5c15f",
  Other: "#9baba5",
  Salary: "#75ae8e",
  Freelance: "#8e9be0",
  Business: "#e5a56e",
  Gift: "#d889ad",
  Stocks: "#8e9be0",
  Funds: "#70aaa0",
  Crypto: "#e5a56e",
  Retirement: "#75ae8e",
  Interest: "#9baba5",
  "Fees & charges": "#c99758",
};

const PAYMENT_METHOD_OPTIONS = [
  "Cash",
  "M-Pesa",
  "Airtel Money",
  "Bank transfer",
  "Debit card",
  "Credit card",
  "Cheque",
  "Payroll deduction",
  "PayPal",
];

const APP_TOUR_STEPS = [
  {
    page: "Overview",
    title: "Your financial snapshot",
    description: "See your income, expenses, investments, and recent activity together. This is your starting point each time you open Ledgerly.",
  },
  {
    page: "Transactions",
    title: "Track your transactions",
    description: "Record and organize income, expenses, and investments. Amounts and transaction costs can be changed for 24 hours after creation.",
  },
  {
    page: "Analytics",
    title: "Understand your trends",
    description: "Explore how your income and spending change over time, and see which categories account for your expenses.",
  },
  {
    page: "Budgets",
    title: "Stay on top of budgets",
    description: "Set monthly category limits. Ledgerly warns you when spending approaches 80% of a limit and when you reach or exceed it.",
  },
  {
    page: "Goals",
    title: "Build toward your goals",
    description: "Create savings goals, link investment contributions, and track your portfolio holdings in one place.",
  },
  {
    page: "Debts",
    title: "Manage borrowing and lending",
    description: "Track loans, payments, interest, and projected repayment schedules for money you borrow or lend.",
  },
];

const categoryIcons = {
  "Food & drink": Utensils,
  GF: Heart,
  Transport: CarFront,
  Shopping: ShoppingBag,
  Housing: House,
  Health: HeartPulse,
  Entertainment: Coffee,
  Salary: BriefcaseBusiness,
  Freelance: FileText,
  Stocks: BarChart3,
  Funds: BarChart3,
};

function toDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readPayslipPdf(file) {
  return import("./lib/readPayslipPdf.js").then(({ readPayslipPdf: readPdf }) => readPdf(file));
}

function getPreviousMonthPeriod(date = new Date()) {
  const start = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  const key = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`;
  return {
    key,
    label: start.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
  };
}

function isMonthlyWrapReplayAvailable(date = new Date()) {
  return date.getDate() >= 10 && date.getDate() <= 13;
}

function summarizeMonth(transactions, periodKey) {
  const monthTransactions = transactions.filter((transaction) =>
    typeof transaction.date === "string" && transaction.date.startsWith(periodKey),
  );
  const totals = monthTransactions.reduce((summary, transaction) => {
    if (transaction.type === "Income") summary.income += transaction.amount;
    if (transaction.type === "Expense") summary.spending += transaction.amount;
    if (transaction.type === "Investment") summary.investments += transaction.amount;
    return summary;
  }, { income: 0, spending: 0, investments: 0 });
  const spendingByCategory = monthTransactions
    .filter((transaction) => transaction.type === "Expense")
    .reduce((groups, transaction) => {
      groups[transaction.category] = (groups[transaction.category] ?? 0) + transaction.amount;
      return groups;
    }, {});
  const topCategories = Object.entries(spendingByCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, amount]) => ({ name, amount }));
  const biggestExpense = monthTransactions
    .filter((transaction) => transaction.type === "Expense")
    .reduce((biggest, transaction) => !biggest || transaction.amount > biggest.amount ? transaction : biggest, null);

  return {
    ...totals,
    net: totals.income - totals.spending - totals.investments,
    topCategory: topCategories[0] ?? null,
    topCategories,
    biggestExpense,
  };
}

function readStoredData(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? fallback : JSON.parse(stored);
  } catch {
    return fallback;
  }
}

function getLedgerLoadError(error) {
  const message = error?.message || "";
  if (error?.code === "PGRST205"
    || ["public.transactions", "public.debts", "public.debt_payments", "public.recurring_expenses", "public.beneficiaries"].some((table) => message.includes(table) && message.includes("schema cache"))) {
    return "We couldn't open your financial data just now. Please try again, and contact support if the problem continues.";
  }
  return "We couldn't connect to your ledger. Check your connection and try again.";
}

function formatCurrency(value, currency, compact = false) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: compact ? 0 : 2,
    notation: compact ? "compact" : "standard",
  }).format(value);
}

function startOfMonth(monthOffset = 0) {
  const date = new Date();
  return new Date(date.getFullYear(), date.getMonth() + monthOffset, 1);
}

function getMonthLabel(date) {
  return date.toLocaleDateString(undefined, { month: "short" });
}

function App() {
  const [transactions, setTransactions] = useState([]);
  const [customCategories, setCustomCategories] = useState({ Expense: [], Income: [], Investment: [] });
  const [budgets, setBudgets] = useState([]);
  const [goals, setGoals] = useState([]);
  const [holdings, setHoldings] = useState([]);
  const [debts, setDebts] = useState([]);
  const [recurringExpenses, setRecurringExpenses] = useState([]);
  const [savedBeneficiaries, setSavedBeneficiaries] = useState([]);
  const currency = "KES";
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerLoadedUserId, setLedgerLoadedUserId] = useState(null);
  const [ledgerError, setLedgerError] = useState("");
  const [ledgerRetry, setLedgerRetry] = useState(0);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [offlineMode, setOfflineMode] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [authError, setAuthError] = useState("");
  const [theme, setTheme] = useState(() => {
    const stored = readStoredData("ledgerly-theme-preference", null);
    return stored === "dark" ? "dark" : "light";
  });
  const [valuesHidden, setValuesHidden] = useState(() => readStoredData("ledgerly-values-hidden", false) === true);
  const [activePage, setActivePage] = useState("Overview");
  const [tourStep, setTourStep] = useState(null);
  const [range, setRange] = useState("30 days");
  const [customDateRange, setCustomDateRange] = useState(getDefaultDateRange);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All types");
  const [categoryFilter, setCategoryFilter] = useState("All categories");
  const [modalOpen, setModalOpen] = useState(false);
  const [payslipImportOpen, setPayslipImportOpen] = useState(false);
  const [transactionToEdit, setTransactionToEdit] = useState(null);
  const [transactionInitialValues, setTransactionInitialValues] = useState({});
  const [budgetModal, setBudgetModal] = useState(null);
  const [goalModal, setGoalModal] = useState(null);
  const [holdingModal, setHoldingModal] = useState(null);
  const [debtModal, setDebtModal] = useState(null);
  const [debtPaymentModal, setDebtPaymentModal] = useState(null);
  const [recurringExpenseModal, setRecurringExpenseModal] = useState(null);
  const [recurringPaymentModal, setRecurringPaymentModal] = useState(null);
  const [financialReportOpen, setFinancialReportOpen] = useState(false);
  const [reportEmailSettingsOpen, setReportEmailSettingsOpen] = useState(false);
  const [reportEmailEnabled, setReportEmailEnabled] = useState(false);
  const [reportFrequency, setReportFrequency] = useState("monthly");
  const [toast, setToast] = useState("");
  const [toastTone, setToastTone] = useState("success");
  const [dismissedReminderIds, setDismissedReminderIds] = useState([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [monthlyWrapReplayAvailable, setMonthlyWrapReplayAvailable] = useState(isMonthlyWrapReplayAvailable);
  const [monthlyWrapOpen, setMonthlyWrapOpen] = useState(() => {
    const now = new Date();
    const period = getPreviousMonthPeriod(now);
    return isMonthlyWrapReplayAvailable(now)
      && readStoredData("ledgerly-monthly-wrap-dismissed", null) !== period.key;
  });
  const [reminderMonthKey, setReminderMonthKey] = useState(() => toDateInput(new Date()).slice(0, 7));
  const userId = session?.user?.id;
  const syncingRef = useRef(false);
  const dismissedRemindersKey = userId ? `ledgerly-reminders-dismissed:${userId}:${reminderMonthKey}` : "";
  const reminderPromptKey = userId ? `ledgerly-reminders-opened:${userId}:${reminderMonthKey}` : "";

  function applyLedgerSnapshot(ledger) {
    setTransactions(ledger.transactions);
    setCustomCategories(ledger.customCategories);
    setBudgets(ledger.budgets);
    setGoals(ledger.goals);
    setHoldings(ledger.holdings);
    setDebts(ledger.debts);
    setRecurringExpenses(ledger.recurringExpenses);
    setSavedBeneficiaries(ledger.beneficiaries);
    setReportEmailEnabled(Boolean(ledger.reportEmailEnabled));
    setReportFrequency(ledger.reportFrequency === "weekly" ? "weekly" : "monthly");
    setOfflineMode(Boolean(ledger.isOffline));
  }

  async function syncLedger(accountId, refreshWhenIdle = false) {
    if (!accountId || !navigator.onLine || syncingRef.current) return;
    syncingRef.current = true;
    setIsSyncing(true);
    setSyncError("");
    try {
      let result;
      try {
        result = await syncPendingLedgerOperations(accountId);
      } catch (error) {
        console.error("Unable to sync offline ledger changes:", error);
        setSyncError("Some changes are still waiting to sync. They remain saved on this device; we’ll try again when your connection is available.");
        const count = await getPendingLedgerCount(accountId).catch((countError) => {
          console.error("Unable to read pending ledger changes:", countError);
          return null;
        });
        if (count !== null) setPendingSyncCount(count);
        return;
      }

      setPendingSyncCount(result.pending);
      if (result.synced > 0 || refreshWhenIdle) {
        try {
          const ledger = await loadLedger(accountId);
          applyLedgerSnapshot(ledger);
          setLedgerLoadedUserId(accountId);
        } catch (error) {
          console.error("Could not refresh the ledger after syncing:", error);
          setSyncError(result.pending > 0
            ? "Some changes are still waiting to sync. They remain saved on this device; we’ll try again when your connection is available."
            : "Your latest ledger could not be refreshed. Please try again.");
        }
      }
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }
  const dateRangeBounds = useMemo(
    () => getDateRangeBounds(range, customDateRange),
    [range, customDateRange],
  );

  useEffect(() => {
    if (!supabaseConfigured || !supabase) {
      setAuthReady(true);
      return undefined;
    }

    let active = true;
    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setAuthError(error.message);
        setSession(data.session);
        setAuthReady(true);
      })
      .catch((error) => {
        if (!active) return;
        setAuthError(error.message || "Unable to check your sign-in status.");
        setAuthReady(true);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthError("");
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!userId) {
      setTransactions([]);
      setCustomCategories({ Expense: [], Income: [], Investment: [] });
      setBudgets([]);
      setGoals([]);
      setHoldings([]);
      setDebts([]);
      setRecurringExpenses([]);
      setSavedBeneficiaries([]);
      setReportEmailEnabled(false);
      setReportFrequency("monthly");
      setLedgerLoadedUserId(null);
      setActivePage("Overview");
      setTourStep(null);
      setDismissedReminderIds([]);
      setNotificationsOpen(false);
      setLedgerLoading(false);
      setOfflineMode(false);
      setPendingSyncCount(0);
      setSyncError("");
      return () => { active = false; };
    }

    setLedgerLoading(true);
    setLedgerLoadedUserId(null);
    setLedgerError("");
    setTransactions([]);
    setCustomCategories({ Expense: [], Income: [], Investment: [] });
    setBudgets([]);
    setGoals([]);
    setHoldings([]);
    setDebts([]);
    setRecurringExpenses([]);
    setSavedBeneficiaries([]);
    loadLedger(userId)
      .then((ledger) => {
        if (!active) return;
        applyLedgerSnapshot(ledger);
        setLedgerLoadedUserId(userId);
        const tourStorageKey = `ledgerly-app-tour:${userId}`;
        if (readStoredData(tourStorageKey, null) === "completed") {
          setTourStep(null);
        } else {
          setActivePage("Overview");
          setTourStep(0);
        }
      })
      .catch((error) => {
        if (active) {
          console.error("Unable to load ledger:", error);
          setLedgerError(getLedgerLoadError(error));
        }
      })
      .finally(() => {
        if (active) setLedgerLoading(false);
      });

    return () => { active = false; };
  }, [userId, ledgerRetry]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;

    const updatePendingCount = () => {
      getPendingLedgerCount(userId)
        .then((count) => { if (active) setPendingSyncCount(count); })
        .catch((error) => console.error("Unable to read pending ledger changes:", error));
    };
    const handleOnline = () => {
      setIsOnline(true);
      syncLedger(userId, true);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setOfflineMode(true);
    };
    const handleOutboxChange = (event) => {
      if (event.detail?.userId !== userId) return;
      updatePendingCount();
      if (event.detail.change === "added" && navigator.onLine) syncLedger(userId);
    };
    const handleFocus = () => {
      if (navigator.onLine) syncLedger(userId);
    };

    updatePendingCount();
    getPendingLedgerCount(userId)
      .then((count) => { if (active && count > 0 && navigator.onLine) syncLedger(userId); })
      .catch((error) => console.error("Unable to read pending ledger changes:", error));
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("ledger-outbox-change", handleOutboxChange);

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("ledger-outbox-change", handleOutboxChange);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || ledgerLoadedUserId !== userId) return;
    saveLedgerSnapshot(userId, {
      transactions,
      customCategories,
      budgets,
      goals,
      holdings,
      debts,
      recurringExpenses,
      beneficiaries: savedBeneficiaries,
      currency,
      reportEmailEnabled,
      reportFrequency,
    }).catch((error) => {
      console.error("Could not save an offline ledger snapshot:", error);
      showToast("Your ledger is open, but this device could not save an offline copy.", "warning");
    });
  }, [userId, ledgerLoadedUserId, transactions, customCategories, budgets, goals, holdings, debts, recurringExpenses, savedBeneficiaries, currency, reportEmailEnabled, reportFrequency]);

  useEffect(() => {
    if (!userId) return;
    const savedDismissedReminderIds = readStoredData(dismissedRemindersKey, []);
    setDismissedReminderIds(Array.isArray(savedDismissedReminderIds) ? savedDismissedReminderIds : []);
  }, [userId, dismissedRemindersKey]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem("ledgerly-theme-preference", JSON.stringify(theme));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#121713" : "#217346");
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.valuesHidden = String(valuesHidden);
    try {
      localStorage.setItem("ledgerly-values-hidden", JSON.stringify(valuesHidden));
    } catch (error) {
      showToast(`Could not save your privacy preference: ${error.message || String(error)}`, "warning");
    }
  }, [valuesHidden]);

  useEffect(() => {
    function checkMonthlyWrapAvailability() {
      const now = new Date();
      const period = getPreviousMonthPeriod(now);
      const isAvailable = isMonthlyWrapReplayAvailable(now);
      setReminderMonthKey(toDateInput(now).slice(0, 7));
      setMonthlyWrapReplayAvailable(isAvailable);
      if (isAvailable && readStoredData("ledgerly-monthly-wrap-dismissed", null) !== period.key) {
        setMonthlyWrapOpen(true);
      }
    }

    const interval = window.setInterval(checkMonthlyWrapAvailability, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    function handleBeforeInstallPrompt(event) {
      event.preventDefault();
      setInstallPrompt(event);
    }
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", () => setInstallPrompt(null));
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
  }, []);

  useEffect(() => {
    function handleAddTransactionShortcut(event) {
      const target = event.target;
      const isTyping = target instanceof HTMLElement
        && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if (event.key.toLowerCase() !== "t" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || isTyping) return;
      if (!userId || modalOpen || tourStep !== null) return;
      event.preventDefault();
      openAddTransaction();
    }

    window.addEventListener("keydown", handleAddTransactionShortcut);
    return () => window.removeEventListener("keydown", handleAddTransactionShortcut);
  }, [userId, modalOpen, tourStep]);

  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  const categoryOptions = useMemo(
    () => Object.fromEntries(Object.keys(CATEGORIES).map((type) => [type, [...CATEGORIES[type], ...customCategories[type]]])),
    [customCategories],
  );
  const availableBudgetCategories = categoryOptions.Expense.filter((category) =>
    !budgets.some((budget) => budget.category === category && budget.id !== budgetModal?.id),
  );
  const eligibleGoalTransactions = transactions.filter((transaction) =>
    transaction.type === "Investment"
    && !goals.some((goal) =>
      goal.id !== goalModal?.id
      && (goal.transactionIds.includes(transaction.id) || transaction.goalId === goal.id),
    ),
  );
  const regularSavingsTransactions = transactions.filter((transaction) =>
    transaction.type === "Investment"
    && !transaction.goalId
    && !goals.some((goal) => goal.transactionIds.includes(transaction.id)),
  );

  const monthlyWrapPeriod = getPreviousMonthPeriod();
  const monthlyWrapSummary = useMemo(
    () => summarizeMonth(transactions, monthlyWrapPeriod.key),
    [transactions, monthlyWrapPeriod.key],
  );

  function showToast(message, tone = "success") {
    setToast(message);
    setToastTone(tone);
    window.setTimeout(() => setToast(""), 4000);
  }

  function budgetWarningMessage(warning) {
    const spent = formatCurrency(warning.spent, currency);
    const limit = formatCurrency(warning.limit, currency);
    if (warning.status === "exceeded") {
      return `Budget exceeded: ${warning.category} is at ${spent} of ${limit}.`;
    }
    if (warning.status === "reached") {
      return `Budget reached: ${warning.category} is at ${spent} of ${limit}.`;
    }
    return `Budget warning: ${warning.category} has reached ${warning.percent}% of its monthly limit.`;
  }

  function showOperationError(action, error) {
    showToast(`${action}: ${error.message || String(error)}`);
  }

  async function addCategory(type, value) {
    const name = value.trim();
    const existing = categoryOptions[type] ?? [];
    if (!name) return { error: "Enter a category name." };
    if (existing.some((category) => category.toLowerCase() === name.toLowerCase())) {
      return { error: "That category already exists." };
    }

    try {
      await saveCategoryRecord(userId, type, name);
      setCustomCategories((current) => ({ ...current, [type]: [...current[type], name] }));
      return { category: name };
    } catch (error) {
      return { error: `Could not save category: ${error.message || String(error)}` };
    }
  }

  const filteredTransactions = useMemo(() => {
    return transactions
      .filter((transaction) => isDateWithinRange(transaction.date, dateRangeBounds))
      .filter((transaction) => typeFilter === "All types" || transaction.type === typeFilter)
      .filter((transaction) => categoryFilter === "All categories" || transaction.category === categoryFilter)
      .filter((transaction) => {
        const query = search.trim().toLowerCase();
        return !query || `${transaction.name} ${transaction.category} ${transaction.note ?? ""} ${transaction.paymentMethod ?? ""} ${transaction.reference ?? ""} ${transaction.person ?? ""}`.toLowerCase().includes(query);
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [transactions, dateRangeBounds, typeFilter, categoryFilter, search]);

  const totals = useMemo(() => {
    const inRange = transactions.filter((transaction) =>
      isDateWithinRange(transaction.date, dateRangeBounds),
    );
    const income = inRange.filter((item) => item.type === "Income").reduce((sum, item) => sum + item.amount, 0);
    const expenses = inRange.filter((item) => item.type === "Expense").reduce((sum, item) => sum + item.amount, 0);
    const investments = inRange.filter((item) => item.type === "Investment").reduce((sum, item) => sum + item.amount, 0);
    return { income, expenses, investments, net: income - expenses - investments };
  }, [transactions, dateRangeBounds]);

  const monthlyData = useMemo(() => {
    return Array.from({ length: 6 }, (_, index) => {
      const month = startOfMonth(index - 5);
      const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
      const monthTransactions = transactions.filter((item) => item.date.startsWith(monthKey));
      const income = monthTransactions.filter((item) => item.type === "Income").reduce((sum, item) => sum + item.amount, 0);
      const expenses = monthTransactions.filter((item) => item.type === "Expense").reduce((sum, item) => sum + item.amount, 0);
      const investments = monthTransactions.filter((item) => item.type === "Investment").reduce((sum, item) => sum + item.amount, 0);
      return { month: getMonthLabel(month), income, expenses, investments, net: income - expenses - investments };
    });
  }, [transactions]);

  const expenseCategories = useMemo(() => {
    const expenses = transactions
      .filter((item) => item.type === "Expense" && isDateWithinRange(item.date, dateRangeBounds))
      .reduce((groups, item) => {
        groups[item.category] = (groups[item.category] ?? 0) + item.amount;
        return groups;
      }, {});
    return Object.entries(expenses)
      .map(([name, value]) => ({ name, value, color: CATEGORY_COLORS[name] ?? "#9baba5" }))
      .sort((a, b) => b.value - a.value);
  }, [transactions, dateRangeBounds]);

  const monthlySpendingByCategory = useMemo(() => {
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    return transactions
      .filter((transaction) => transaction.type === "Expense" && transaction.date.startsWith(monthKey))
      .reduce((spending, transaction) => {
        spending[transaction.category] = (spending[transaction.category] ?? 0) + transaction.amount;
        return spending;
      }, {});
  }, [transactions]);

  const budgetSummaries = useMemo(
    () => budgets.map((budget) => ({ ...budget, spent: monthlySpendingByCategory[budget.category] ?? 0 })),
    [budgets, monthlySpendingByCategory],
  );

  const goalSummaries = useMemo(
    () => goals.map((goal) => {
      const current = transactions
        .filter((transaction) =>
          transaction.type === "Investment"
          && (goal.transactionIds.includes(transaction.id) || transaction.goalId === goal.id),
        )
        .reduce((sum, transaction) => sum + transaction.amount, 0);
      return { ...goal, current };
    }),
    [goals, transactions],
  );

  const financeReminders = useMemo(() => {
    const reminders = [];
    goalSummaries.forEach((goal) => {
      if (goal.archived || goal.isRegularSavings) return;
      const contributedThisMonth = transactions.some((transaction) =>
        transaction.type === "Investment"
        && transaction.date.startsWith(reminderMonthKey)
        && (transaction.goalId === goal.id || (goal.transactionIds ?? []).includes(transaction.id)),
      );
      if (goal.current < goal.target && !contributedThisMonth) {
        reminders.push({
          id: `goal:${goal.id}`,
          kind: "Goal",
          title: `Contribute to ${goal.name}`,
          description: `${formatCurrency(goal.current, currency)} of ${formatCurrency(goal.target, currency)} saved so far. Add this month's contribution.`,
          actionLabel: "Contribute",
          goalId: goal.id,
        });
      }
    });

    const hasInvestments = holdings.length > 0 || transactions.some((transaction) => transaction.type === "Investment");
    const contributedThisMonth = transactions.some((transaction) =>
      transaction.type === "Investment" && transaction.date.startsWith(reminderMonthKey),
    );
    if (hasInvestments && !contributedThisMonth) {
      reminders.push({
        id: "investment:portfolio",
        kind: "Investment",
        title: "Add an investment contribution",
        description: "Record this month's contribution to keep your investment activity up to date.",
        actionLabel: "Record contribution",
      });
    }

    debts.forEach((debt) => {
      const outstanding = getDebtOutstanding(debt);
      if (outstanding <= 0) return;
      const installment = getNextUnpaidInstallment(debt);
      if (!installment || installment.date.slice(0, 7) > reminderMonthKey) return;
      const borrowed = debt.direction === "Borrowed";
      reminders.push({
        id: `loan:${debt.id}`,
        kind: "Loan",
        title: `${borrowed ? "Loan payment" : "Repayment"} reminder: ${debt.name}`,
        description: `${borrowed ? "Installment" : "Expected installment"} ${installment.installmentNumber} of ${formatCurrency(installment.paymentAmount, currency)} is due ${formatDate(installment.date)}.`,
        actionLabel: borrowed ? "Record payment" : "Record repayment",
        debt,
        installment,
      });
    });

    const today = toDateInput(new Date());
    const todayDate = new Date(`${today}T00:00:00`);
    recurringExpenses.forEach((expense) => {
      const dueDate = new Date(`${expense.dueDate}T00:00:00`);
      const daysUntilDue = Math.round((dueDate - todayDate) / 86400000);
      if (!Number.isFinite(daysUntilDue) || daysUntilDue > 3) return;
      reminders.push({
        id: `recurring:${expense.id}:${expense.dueDate}`,
        kind: "Recurring expense",
        title: `${expense.name} is due`,
        description: `${formatCurrency(expense.amount, currency)} ${daysUntilDue < 0 ? `was due ${formatDate(expense.dueDate)}` : `is due ${formatDate(expense.dueDate)}`}. Record the payment when paid.`,
        actionLabel: "Record payment",
        recurringExpense: expense,
      });
    });

    const dismissedIds = new Set(dismissedReminderIds);
    return reminders.filter((reminder) => !dismissedIds.has(reminder.id));
  }, [goalSummaries, transactions, reminderMonthKey, currency, holdings, debts, recurringExpenses, dismissedReminderIds]);

  useEffect(() => {
    if (!userId || ledgerLoadedUserId !== userId || ledgerLoading || tourStep !== null || !financeReminders.length) return;
    if (readStoredData(reminderPromptKey, false) === true) return;
    setNotificationsOpen(true);
    try {
      localStorage.setItem(reminderPromptKey, JSON.stringify(true));
    } catch (error) {
      showToast(`Could not save your reminder preference: ${error.message || String(error)}`, "warning");
    }
  }, [userId, ledgerLoadedUserId, ledgerLoading, tourStep, financeReminders.length, reminderPromptKey]);

  const portfolioSummary = useMemo(() => holdings.reduce((summary, holding) => ({
    costBasis: summary.costBasis + holding.costBasis,
    currentValue: summary.currentValue + holding.currentValue,
  }), { costBasis: 0, currentValue: 0 }), [holdings]);

  const personTransfers = useMemo(() => {
    return transactions
      .filter((transaction) => transaction.isPersonTransfer && transaction.person?.trim())
      .filter((transaction) => isDateWithinRange(transaction.date, dateRangeBounds))
      .sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date))
      .slice(0, 10);
  }, [transactions, dateRangeBounds]);

  const biggestCategory = expenseCategories[0];
  const previousMonth = monthlyData[monthlyData.length - 2];
  const currentMonth = monthlyData[monthlyData.length - 1];
  const expenseChange = previousMonth?.expenses
    ? ((currentMonth.expenses - previousMonth.expenses) / previousMonth.expenses) * 100
    : null;

  function openAddTransaction(initialValues = {}) {
    setTransactionToEdit(null);
    setTransactionInitialValues(CATEGORIES[initialValues.type] ? initialValues : {});
    setModalOpen(true);
  }

  function openEditTransaction(transaction) {
    setTransactionToEdit(transaction);
    setTransactionInitialValues({});
    setModalOpen(true);
  }

  function closeTransactionModal() {
    setModalOpen(false);
    setTransactionToEdit(null);
    setTransactionInitialValues({});
  }

  function dismissReminder(id) {
    const nextDismissedIds = [...new Set([...dismissedReminderIds, id])];
    try {
      localStorage.setItem(dismissedRemindersKey, JSON.stringify(nextDismissedIds));
    } catch (error) {
      showToast(`Could not save your reminder preference: ${error.message || String(error)}`, "warning");
    }
    setDismissedReminderIds(nextDismissedIds);
  }

  function handleReminderAction(reminder) {
    dismissReminder(reminder.id);
    setNotificationsOpen(false);
    if (reminder.kind === "Recurring expense") {
      setActivePage("Recurring");
      setRecurringPaymentModal(reminder.recurringExpense);
    } else if (reminder.kind === "Goal") {
      setActivePage("Transactions");
      openAddTransaction({ type: "Investment", goalId: reminder.goalId });
    } else if (reminder.kind === "Investment") {
      setActivePage("Transactions");
      openAddTransaction({ type: "Investment" });
    } else {
      setActivePage("Debts");
      setDebtPaymentModal({ debt: reminder.debt, installment: reminder.installment });
    }
  }

  async function handleSaveTransaction(transaction) {
    const existingTransaction = transactions.find((item) => item.id === transaction.id);
    const isEditing = Boolean(existingTransaction);
    if (existingTransaction
      && hasTransactionAmountChanges(existingTransaction, transaction)
      && !canEditTransactionAmounts(existingTransaction)) {
      showToast("Amount and transaction cost can only be changed during the first 24 hours after creation.", "warning");
      return;
    }
    const transactionToSave = {
      ...transaction,
      createdAt: existingTransaction
        ? existingTransaction.createdAt ?? transaction.createdAt
        : new Date().toISOString(),
    };
    try {
      const recurringGoal = goals.find((goal) => goal.id === transactionToSave.goalId);
      const allocations = !isEditing && transactionToSave.type === "Investment" && recurringGoal?.recurringContribution
        && transactionToSave.amount > recurringGoal.contributionAmount
        ? splitRecurringAmount(
          transactionToSave.amount,
          recurringGoal.contributionAmount,
          transactionToSave.date,
          recurringGoal.contributionFrequency,
        )
        : [{ amount: transactionToSave.amount, date: transactionToSave.date }];
      const allocationsWithCost = allocateCostAcrossPayments(transactionToSave.cost, allocations);
      const transactionsToSave = allocationsWithCost.map((allocation, index) => ({
        ...transactionToSave,
        id: index === 0 ? transactionToSave.id : crypto.randomUUID(),
        amount: allocation.amount,
        date: allocation.date,
        cost: allocation.cost,
      }));
      if (transactionsToSave.length > 1) {
        await saveTransactionsRecord(userId, transactionsToSave);
      } else {
        await saveTransactionRecord(userId, transactionsToSave[0]);
      }

      const warning = getBudgetWarning(transactionToSave, transactions, budgets);
      setTransactions((current) => isEditing
        ? current.map((item) => item.id === transactionToSave.id ? transactionsToSave[0] : item)
        : [...transactionsToSave, ...current]);
      closeTransactionModal();
      showToast(
        warning
          ? budgetWarningMessage(warning)
          : isEditing
            ? "Transaction updated"
            : transactionsToSave.length > 1
              ? `${transactionsToSave.length} goal contributions allocated across scheduled periods`
              : "Transaction added",
        warning ? "warning" : "success",
      );
    } catch (error) {
      showOperationError(isEditing ? "Could not update transaction" : "Could not save transaction", error);
    }
  }

  async function handleSaveBeneficiary(name) {
    const saved = await saveBeneficiaryRecord(userId, name);
    setSavedBeneficiaries((current) => current.some((item) => item.toLowerCase() === saved.name.toLowerCase())
      ? current
      : [...current, saved.name].sort((left, right) => left.localeCompare(right)));
    showToast("Beneficiary saved");
  }

  async function handleImportPayslipTransactions(importedTransactions) {
    const results = await Promise.allSettled(importedTransactions.map(async (transaction) => {
      const ledgerTransaction = { ...transaction, createdAt: new Date().toISOString() };
      const debtPayment = ledgerTransaction.debtPayment;
      delete ledgerTransaction.debtPayment;
      delete ledgerTransaction.debtId;
      delete ledgerTransaction.debtPaymentCandidate;
      if (!debtPayment) {
        await saveTransactionRecord(userId, ledgerTransaction);
        return { entryId: transaction.id, transaction: ledgerTransaction };
      }

      const debt = debts.find((item) => item.id === debtPayment.debtId);
      if (!debt || debt.direction !== "Borrowed") throw new Error("The selected borrowed loan could not be found.");
      const interestTransactionId = await recordDebtPaymentRecord(userId, debtPayment);
      const interestTransaction = debtPayment.interestAmount > 0 ? {
        id: interestTransactionId,
        debtPaymentId: debtPayment.id,
        name: `Interest: ${debt.name}`,
        category: "Interest",
        type: "Expense",
        amount: debtPayment.interestAmount,
        cost: 0,
        date: debtPayment.date,
        createdAt: new Date().toISOString(),
        note: debtPayment.note,
        isPersonTransfer: false,
        person: "",
        goalId: "",
        paymentMethod: debtPayment.paymentMethod,
        reference: debtPayment.reference,
      } : null;
      return { entryId: transaction.id, debtPayment, interestTransaction };
    }));
    const savedRecords = results
      .filter((result) => result.status === "fulfilled")
      .map((result) => result.value);
    const savedTransactions = savedRecords.flatMap((record) =>
      record.transaction ? [record.transaction] : record.interestTransaction ? [record.interestTransaction] : [],
    );
    const savedDebtPayments = savedRecords
      .map((record) => record.debtPayment)
      .filter(Boolean);
    const failures = results
      .map((result, index) => result.status === "rejected"
        ? { id: importedTransactions[index].id, message: result.reason?.message || "Unable to save this entry." }
        : null)
      .filter(Boolean);

    if (savedTransactions.length) {
      setTransactions((current) => [...savedTransactions, ...current]);
    }
    if (savedDebtPayments.length) {
      setDebts((current) => current.map((debt) => {
        const payments = savedDebtPayments.filter((payment) => payment.debtId === debt.id);
        return payments.length ? { ...debt, payments: [...payments, ...(debt.payments ?? [])] } : debt;
      }));
    }
    if (failures.length) {
      showToast(`Saved ${savedRecords.length}; ${failures.length} payslip ${failures.length === 1 ? "entry needs" : "entries need"} attention.`, "warning");
    } else {
      setPayslipImportOpen(false);
      showToast(`Imported ${savedRecords.length} payslip ${savedRecords.length === 1 ? "entry" : "entries"}.`);
    }
    return { savedIds: savedRecords.map((record) => record.entryId), failures };
  }

  async function handleSaveRecurringExpense(expense) {
    const isEditing = recurringExpenses.some((item) => item.id === expense.id);
    try {
      await saveRecurringExpenseRecord(userId, expense);
      setRecurringExpenses((current) => isEditing
        ? current.map((item) => item.id === expense.id ? expense : item)
        : [...current, expense].sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
      setRecurringExpenseModal(null);
      showToast(isEditing ? "Recurring expense updated" : "Recurring expense added");
    } catch (error) {
      showOperationError("Could not save recurring expense", error);
    }
  }

  async function handleDeleteRecurringExpense(id) {
    try {
      await deleteRecurringExpenseRecord(userId, id);
      setRecurringExpenses((current) => current.filter((expense) => expense.id !== id));
      showToast("Recurring expense deleted");
    } catch (error) {
      showOperationError("Could not delete recurring expense", error);
    }
  }

  async function handleRecordRecurringPayment(payment) {
    const expense = recurringExpenses.find((item) => item.id === payment.recurringExpenseId);
    if (!expense) {
      showToast("Could not record payment: recurring expense was not found.");
      return;
    }
    try {
      await recordRecurringExpensePaymentsRecord(userId, payment.allocations);
      const periodCents = Math.round(expense.amount * 100);
      const availableCents = Math.round(payment.amount * 100) + Math.round((expense.carryForward ?? 0) * 100);
      const periodsCovered = Math.max(1, Math.floor(availableCents / periodCents));
      const carryForward = Math.max(0, availableCents - periodsCovered * periodCents) / 100;
      const createdAt = new Date().toISOString();
      const transactionsToAdd = payment.allocations.map((allocation) => ({
        id: allocation.id,
        name: expense.name,
        category: expense.category,
        type: "Expense",
        amount: allocation.amount,
        cost: allocation.cost,
        date: allocation.date,
        createdAt,
        note: allocation.note || expense.note || "",
        isPersonTransfer: false,
        person: "",
        goalId: "",
        debtPaymentId: "",
        debtProcessingFeeDebtId: "",
        recurringExpenseId: expense.id,
        paymentMethod: allocation.paymentMethod,
        reference: allocation.reference,
      }));
      setTransactions((current) => [...transactionsToAdd, ...current]);
      setRecurringExpenses((current) => current.map((item) => item.id === expense.id
        ? {
          ...item,
          dueDate: Array.from({ length: periodsCovered }).reduce(
            (dueDate) => addRecurrenceDate(dueDate, item.frequency), item.dueDate,
          ),
          carryForward,
        }
        : item));
      setRecurringPaymentModal(null);
      showToast(payment.allocations.length > 1
        ? `${payment.allocations.length} recurring payments allocated across scheduled periods`
        : "Recurring expense payment recorded");
    } catch (error) {
      showOperationError("Could not record recurring expense payment", error);
    }
  }

  async function handleSaveBudget(budget) {
    const existingIndex = budgets.findIndex((item) => item.id === budget.id);
    const nextBudgets = existingIndex === -1
      ? [...budgets, budget]
      : budgets.map((item) => item.id === budget.id ? budget : item);
    try {
      await saveBudgetRecord(userId, budget);
      setBudgets(nextBudgets);
      setBudgetModal(null);
      const spent = monthlySpendingByCategory[budget.category] ?? 0;
      const percent = (spent / budget.limit) * 100;
      if (percent >= 80) {
        const status = spent > budget.limit ? "exceeded" : spent === budget.limit ? "reached" : "approaching";
        showToast(budgetWarningMessage({
          status,
          category: budget.category,
          spent,
          limit: budget.limit,
          percent: Math.round(percent),
        }), "warning");
      } else {
        showToast("Budget saved");
      }
    } catch (error) {
      showOperationError("Could not save budget", error);
    }
  }

  async function handleDeleteBudget(id) {
    try {
      await deleteBudgetRecord(userId, id);
      setBudgets((current) => current.filter((budget) => budget.id !== id));
    } catch (error) {
      showOperationError("Could not delete budget", error);
    }
  }

  async function handleSaveGoal(goal) {
    const existingIndex = goals.findIndex((item) => item.id === goal.id);
    const nextGoals = existingIndex === -1
      ? [...goals, goal]
      : goals.map((item) => item.id === goal.id ? goal : item);
    const selectedTransactions = new Set(goal.transactionIds);
    const nextTransactions = transactions.map((transaction) => {
      if (selectedTransactions.has(transaction.id)) return { ...transaction, goalId: goal.id };
      if (transaction.goalId === goal.id) return { ...transaction, goalId: "" };
      return transaction;
    });
    try {
      await saveGoalRecord(userId, goal);
      setTransactions(nextTransactions);
      setGoals(nextGoals);
      setGoalModal(null);
      showToast("Goal saved");
    } catch (error) {
      showOperationError("Could not save goal", error);
    }
  }

  async function handleMoveGoalToRegularSavings(goal) {
    const confirmed = window.confirm(
      `Move "${goal.name}" to regular savings? Its target and recurring reminder will be removed, and its contributions will stay grouped in a regular savings card.`,
    );
    if (!confirmed) return;

    const updatedGoal = {
      ...goal,
      recurringContribution: false,
      contributionAmount: null,
      archived: false,
      isRegularSavings: true,
    };
    try {
      await saveGoalRecord(userId, updatedGoal);
      setGoals((current) => current.map((item) => item.id === goal.id ? updatedGoal : item));
      showToast(`Moved "${goal.name}" to regular savings`);
    } catch (error) {
      showOperationError("Could not move goal to regular savings", error);
    }
  }

  async function handleArchiveGoal(goal, archived) {
    const updatedGoal = { ...goal, archived };
    try {
      await saveGoalRecord(userId, updatedGoal);
      setGoals((current) => current.map((item) => item.id === goal.id ? updatedGoal : item));
      showToast(archived ? "Goal archived" : "Goal restored");
    } catch (error) {
      showOperationError(archived ? "Could not archive goal" : "Could not restore goal", error);
    }
  }

  async function handleSaveHolding(holding) {
    const existingIndex = holdings.findIndex((item) => item.id === holding.id);
    const nextHoldings = existingIndex === -1
      ? [...holdings, holding]
      : holdings.map((item) => item.id === holding.id ? holding : item);
    try {
      await saveHoldingRecord(userId, holding);
      setHoldings(nextHoldings);
      setHoldingModal(null);
      showToast("Investment saved");
    } catch (error) {
      showOperationError("Could not save investment", error);
    }
  }

  async function handleDeleteHolding(id) {
    try {
      await deleteHoldingRecord(userId, id);
      setHoldings((current) => current.filter((holding) => holding.id !== id));
    } catch (error) {
      showOperationError("Could not delete investment", error);
    }
  }

  async function handleSaveDebt(debt) {
    const isEditing = debts.some((item) => item.id === debt.id);
    try {
      const processingFeeTransactionId = await saveDebtRecord(userId, debt);
      setDebts((current) => isEditing
        ? current.map((item) => item.id === debt.id ? debt : item)
        : [debt, ...current]);
      if (processingFeeTransactionId) {
        const feeTransaction = {
          id: processingFeeTransactionId,
          debtProcessingFeeDebtId: debt.id,
          name: `Processing fee: ${debt.name}`,
          category: "Fees & charges",
          type: "Expense",
          amount: debt.processingFee,
          cost: 0,
          date: debt.originationDate,
          createdAt: new Date().toISOString(),
          note: `Loan processing fee · ${debt.counterparty}`,
          isPersonTransfer: false,
          person: "",
          goalId: "",
          debtPaymentId: "",
        };
        const warning = getBudgetWarning(feeTransaction, transactions, budgets);
        setTransactions((current) => current.some((item) => item.debtProcessingFeeDebtId === debt.id)
          ? current
          : [feeTransaction, ...current]);
        setDebtModal(null);
        showToast(
          warning ? budgetWarningMessage(warning) : isEditing ? "Loan schedule updated" : "Debt or loan saved",
          warning ? "warning" : "success",
        );
        return;
      }
      setDebtModal(null);
      showToast(isEditing ? "Loan schedule updated" : "Debt or loan saved");
    } catch (error) {
      showOperationError(isEditing ? "Could not update loan schedule" : "Could not save debt or loan", error);
    }
  }

  async function handleRecordDebtPayment(payment) {
    const debt = debts.find((item) => item.id === payment.debtId);
    if (!debt) {
      showToast("Could not record payment: debt or loan was not found.");
      return;
    }

    try {
      const interestTransactionId = await recordDebtPaymentRecord(userId, payment);
      const interestTransaction = payment.interestAmount > 0 ? {
        id: interestTransactionId,
        debtPaymentId: payment.id,
        name: `Interest: ${debt.name}`,
        category: "Interest",
        type: debt.direction === "Borrowed" ? "Expense" : "Income",
        amount: payment.interestAmount,
        cost: payment.paymentCost ?? 0,
        date: payment.date,
        createdAt: new Date().toISOString(),
        note: payment.note,
        isPersonTransfer: false,
        person: "",
        goalId: "",
        paymentMethod: payment.paymentMethod ?? "",
        reference: payment.reference ?? "",
      } : payment.paymentCost > 0 ? {
        id: interestTransactionId,
        debtPaymentId: payment.id,
        name: `Payment cost: ${debt.name}`,
        category: "Fees & charges",
        type: "Expense",
        amount: payment.paymentCost,
        cost: 0,
        date: payment.date,
        createdAt: new Date().toISOString(),
        note: payment.note,
        isPersonTransfer: false,
        person: "",
        goalId: "",
        paymentMethod: payment.paymentMethod ?? "",
        reference: payment.reference ?? "",
      } : null;
      const warning = interestTransaction
        ? getBudgetWarning(interestTransaction, transactions, budgets)
        : null;
      setDebts((current) => current.map((item) => item.id === payment.debtId
        ? { ...item, payments: [payment, ...(item.payments ?? [])] }
        : item));
      if (interestTransaction) setTransactions((current) => [interestTransaction, ...current]);
      setDebtPaymentModal(null);
      showToast(warning ? budgetWarningMessage(warning) : "Payment recorded", warning ? "warning" : "success");
    } catch (error) {
      showOperationError("Could not record payment", error);
    }
  }

  function exportTransactions() {
    const rows = [
      ["Date", "Name", "Type", "Category", "Amount", "Transaction cost", "Payment method", "Transaction reference", "Beneficiary", "Note"],
      ...filteredTransactions.map((transaction) => [
        transaction.date,
        transaction.name,
        transaction.type,
        transaction.category,
        transaction.amount,
        transaction.cost ?? 0,
        transaction.paymentMethod ?? "",
        transaction.reference ?? "",
        transaction.person ?? "",
        transaction.note ?? "",
      ]),
    ];
    const csv = rows.map((row) => row.map((field) => `"${String(field).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "ledgerly-transactions.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function navigate(page) {
    setActivePage(page);
  }

  function finishTour() {
    try {
      localStorage.setItem(`ledgerly-app-tour:${userId}`, JSON.stringify("completed"));
    } catch (error) {
      showToast(`Could not save your tour preference: ${error.message || String(error)}`, "warning");
    }
    setTourStep(null);
    setActivePage("Overview");
  }

  function goToTourStep(nextStep) {
    if (nextStep >= APP_TOUR_STEPS.length) {
      finishTour();
      return;
    }
    const step = APP_TOUR_STEPS[nextStep];
    setActivePage(step.page);
    setTourStep(nextStep);
  }

  function dismissMonthlyWrap() {
    localStorage.setItem("ledgerly-monthly-wrap-dismissed", JSON.stringify(monthlyWrapPeriod.key));
    setMonthlyWrapOpen(false);
  }

  function replayMonthlyWrap() {
    if (monthlyWrapReplayAvailable) setMonthlyWrapOpen(true);
  }

  async function handleSaveReportPreferences(enabled, frequency) {
    try {
      await saveReportPreferencesRecord(userId, enabled, frequency);
      setReportEmailEnabled(enabled);
      setReportFrequency(frequency);
      setReportEmailSettingsOpen(false);
      showToast(enabled
        ? `${frequency === "weekly" ? "Weekly" : "Monthly"} financial reports enabled.`
        : "Email financial reports disabled.");
    } catch (error) {
      showToast(error.message || "Could not save report email preferences.", "warning");
    }
  }

  async function handleSignOut() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) showOperationError("Could not sign out", error);
    } catch (error) {
      showOperationError("Could not sign out", error);
    }
  }

  if (!authReady) {
    return <AppNotice title="Connecting to Ledgerly - Personal Finance" message="Checking your secure sign-in session…" />;
  }
  if (!supabaseConfigured || !supabase) {
    return <AuthScreen configured={false} />;
  }
  if (!session) {
    return <AuthScreen initialError={authError} />;
  }
  if (ledgerError) {
    return (
      <AppNotice
        title="Your financial data is temporarily unavailable"
        message={ledgerError}
        error
        action={<button className="primary-button" onClick={() => setLedgerRetry((current) => current + 1)}>Try again</button>}
      />
    );
  }
  if (ledgerLoading || ledgerLoadedUserId !== userId) {
    return <AppNotice title="Loading your ledger" message="Fetching your data from Supabase…" loading />;
  }

  return (
    <div className="app-shell">
      <header className="workbook-header">
        <div className="workbook-brand">
          <img className="workbook-logo" src="/icon.svg" alt="" />
          <div><strong>Ledgerly</strong><span>Personal Finance</span></div>
        </div>
        <nav className="sheet-tabs" aria-label="Workbook sheets">
          {["Overview", "Transactions", "Recurring", "Analytics", "Budgets", "Goals", "Debts"].map((page) => (
            <button key={page} className={`sheet-tab ${activePage === page ? "active" : ""}`} onClick={() => navigate(page)}>
              {page}{page === "Transactions" && <span>{transactions.length}</span>}
            </button>
          ))}
        </nav>
        <div className="workbook-actions">
          {installPrompt && (
            <button type="button" className="install-button" onClick={installApp}>
              <Download size={15} /> Install app
            </button>
          )}
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setReportEmailSettingsOpen(true)}
            aria-label="Configure emailed financial reports"
            title="Emailed financial reports"
          >
            <Mail size={16} />
          </button>
          <div className="notification-control">
            <button
              type="button"
              className="notification-button"
              onClick={() => setNotificationsOpen((open) => !open)}
              aria-label={financeReminders.length ? `Notifications: ${financeReminders.length} reminders` : "Notifications"}
              aria-expanded={notificationsOpen}
              aria-controls="finance-notification-panel"
              title="Monthly reminders"
            >
              <Bell size={17} />
              {financeReminders.length > 0 && (
                <span className="notification-count">{financeReminders.length > 9 ? "9+" : financeReminders.length}</span>
              )}
            </button>
            {notificationsOpen && (
              <NotificationPanel
                reminders={financeReminders}
                onClose={() => setNotificationsOpen(false)}
                onDismiss={dismissReminder}
                onAction={handleReminderAction}
              />
            )}
          </div>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            type="button"
            className="theme-toggle values-toggle"
            onClick={() => setValuesHidden((hidden) => !hidden)}
            aria-label={valuesHidden ? "Show financial values" : "Hide financial values"}
            aria-pressed={valuesHidden}
            title={valuesHidden ? "Show financial values" : "Hide financial values"}
          >
            {valuesHidden ? <Eye size={16} /> : <EyeOff size={16} />}
          </button>
          <span className="account-email">{session.user.email}</span>
          <button className="secondary-button" onClick={handleSignOut}>Sign out</button>
          <button type="button" className="primary-button add-transaction-button" onClick={openAddTransaction}><Plus size={16} /> Add transaction</button>
        </div>
      </header>

      {(offlineMode || !isOnline || pendingSyncCount > 0 || isSyncing || syncError) && (
        <div className={`offline-sync-banner${syncError ? " warning" : ""}`} role="status">
          <span>
            {!isOnline || offlineMode
              ? "Offline mode: changes are saved on this device."
              : isSyncing
                ? "Syncing your saved changes…"
                : syncError || "Your changes are saved and synced."}
          </span>
          {pendingSyncCount > 0 && <strong>{pendingSyncCount} change{pendingSyncCount === 1 ? "" : "s"} waiting to sync</strong>}
          {isOnline && (pendingSyncCount > 0 || syncError) && !isSyncing && (
            <button type="button" onClick={() => syncLedger(userId, true)}>Retry sync</button>
          )}
        </div>
      )}

      <main className="main-content">
        <div className="page-content">
          {monthlyWrapReplayAvailable && !monthlyWrapOpen && (
            <div className="monthly-wrap-replay-banner">
              <span>Your monthly Wrapped is ready to replay until the 13th.</span>
              <button type="button" className="primary-button" onClick={replayMonthlyWrap}>
                <Sparkles size={15} /> Replay Wrapped
              </button>
            </div>
          )}
          {activePage === "Overview" && (
            <OverviewPage
              currency={currency}
              totals={totals}
              monthlyData={monthlyData}
              expenseCategories={expenseCategories}
              biggestCategory={biggestCategory}
              expenseChange={expenseChange}
              transactions={filteredTransactions}
              range={range}
              setRange={setRange}
              customDateRange={customDateRange}
              setCustomDateRange={setCustomDateRange}
              dateRangeBounds={dateRangeBounds}
              onAdd={openAddTransaction}
              onNavigate={navigate}
              onExport={exportTransactions}
              onEdit={openEditTransaction}
              onGenerateReport={() => setFinancialReportOpen(true)}
            />
          )}

          {activePage === "Transactions" && (
            <TransactionsPage
              transactions={filteredTransactions}
              currency={currency}
              range={range}
              setRange={setRange}
              customDateRange={customDateRange}
              setCustomDateRange={setCustomDateRange}
              search={search}
              setSearch={setSearch}
              typeFilter={typeFilter}
              setTypeFilter={setTypeFilter}
              categoryFilter={categoryFilter}
              setCategoryFilter={setCategoryFilter}
              categories={[...new Set([...Object.values(categoryOptions).flat(), "Interest"])]}
              onAdd={openAddTransaction}
              onExport={exportTransactions}
              onEdit={openEditTransaction}
              onImportPayslip={() => setPayslipImportOpen(true)}
            />
          )}

          {activePage === "Recurring" && (
            <RecurringExpensesPage
              expenses={recurringExpenses}
              currency={currency}
              onAdd={() => setRecurringExpenseModal({})}
              onEdit={setRecurringExpenseModal}
              onDelete={handleDeleteRecurringExpense}
              onRecordPayment={setRecurringPaymentModal}
            />
          )}

          {activePage === "Analytics" && (
            <AnalyticsPage
              currency={currency}
              totals={totals}
              monthlyData={monthlyData}
              expenseCategories={expenseCategories}
              biggestCategory={biggestCategory}
              expenseChange={expenseChange}
              personTransfers={personTransfers}
              range={range}
              setRange={setRange}
              customDateRange={customDateRange}
              setCustomDateRange={setCustomDateRange}
              onAdd={openAddTransaction}
            />
          )}

          {activePage === "Budgets" && (
            <BudgetsPage
              budgets={budgetSummaries}
              categories={availableBudgetCategories}
              currency={currency}
              onAdd={() => setBudgetModal({})}
              onEdit={setBudgetModal}
              onDelete={handleDeleteBudget}
            />
          )}

          {activePage === "Goals" && (
            <GoalsPage
              goals={goalSummaries}
              holdings={holdings}
              portfolioSummary={portfolioSummary}
              regularSavings={regularSavingsTransactions}
              currency={currency}
              investmentCategories={categoryOptions.Investment}
              availableTransactions={eligibleGoalTransactions}
              onAddGoal={() => setGoalModal({})}
              onEditGoal={setGoalModal}
              onMoveGoalToRegularSavings={handleMoveGoalToRegularSavings}
              onArchiveGoal={handleArchiveGoal}
              onContributeGoal={(goal) => openAddTransaction({
                type: "Investment",
                goalId: goal.id,
                name: `Contribution: ${goal.name}`,
                amount: goal.recurringContribution ? String(goal.contributionAmount) : "",
              })}
              onContributeRegularSaving={(saving) => openAddTransaction({
                type: "Investment",
                goalId: saving.id,
                name: `Contribution: ${saving.name}`,
              })}
              onAddRegularSaving={() => openAddTransaction({ type: "Investment", category: "Retirement" })}
              onAddHolding={() => setHoldingModal({})}
              onEditHolding={setHoldingModal}
              onDeleteHolding={handleDeleteHolding}
            />
          )}
          {activePage === "Debts" && (
            <DebtsPage
              debts={debts}
              currency={currency}
              onAdd={() => setDebtModal({})}
              onEdit={(debt) => setDebtModal({ debt })}
              onRecordPayment={(debt, installment) => setDebtPaymentModal({ debt, installment })}
            />
          )}
        </div>
      </main>

      {modalOpen && <TransactionModal transaction={transactionToEdit} initialValues={transactionInitialValues} beneficiaries={[...new Set([...savedBeneficiaries, ...transactions.filter((item) => item.isPersonTransfer && item.person?.trim()).map((item) => item.person.trim())])]} savedBeneficiaries={savedBeneficiaries} onSaveBeneficiary={handleSaveBeneficiary} onClose={closeTransactionModal} onSave={handleSaveTransaction} onAddCategory={addCategory} onCreateGoal={() => setGoalModal({})} categories={categoryOptions} goals={goals} currency={currency} />}
      {payslipImportOpen && <PayslipImportModal categories={categoryOptions} debts={debts} goals={goals} transactions={transactions} onClose={() => setPayslipImportOpen(false)} onCreateGoal={() => setGoalModal({})} onRead={readPayslipPdf} onSave={handleImportPayslipTransactions} currency={currency} />}
      {budgetModal && <BudgetModal budget={budgetModal} categories={availableBudgetCategories} currency={currency} onClose={() => setBudgetModal(null)} onSave={handleSaveBudget} />}
      {goalModal && <GoalModal goal={goalModal} currency={currency} transactions={eligibleGoalTransactions} onClose={() => setGoalModal(null)} onSave={handleSaveGoal} />}
      {holdingModal && <HoldingModal holding={holdingModal} currency={currency} categories={categoryOptions.Investment} onClose={() => setHoldingModal(null)} onSave={handleSaveHolding} onAddCategory={addCategory} />}
      {debtModal && <DebtModal debt={debtModal.debt} currency={currency} onClose={() => setDebtModal(null)} onSave={handleSaveDebt} />}
      {debtPaymentModal && <DebtPaymentModal debt={debtPaymentModal.debt} installment={debtPaymentModal.installment} currency={currency} onClose={() => setDebtPaymentModal(null)} onSave={handleRecordDebtPayment} />}
      {recurringExpenseModal && <RecurringExpenseModal expense={recurringExpenseModal} categories={categoryOptions.Expense} onClose={() => setRecurringExpenseModal(null)} onSave={handleSaveRecurringExpense} />}
      {recurringPaymentModal && <RecurringPaymentModal expense={recurringPaymentModal} currency={currency} onClose={() => setRecurringPaymentModal(null)} onSave={handleRecordRecurringPayment} />}
      {monthlyWrapOpen && <MonthlyWrapModal period={monthlyWrapPeriod} summary={monthlyWrapSummary} currency={currency} onClose={dismissMonthlyWrap} />}
      {financialReportOpen && <FinancialReport transactions={transactions} debts={debts} currency={currency} dateRangeBounds={dateRangeBounds} onClose={() => setFinancialReportOpen(false)} />}
      {reportEmailSettingsOpen && (
        <ReportEmailSettingsModal
          email={session?.user?.email ?? ""}
          enabled={reportEmailEnabled}
          frequency={reportFrequency}
          onClose={() => setReportEmailSettingsOpen(false)}
          onSave={handleSaveReportPreferences}
        />
      )}
      {tourStep !== null && (
        <AppTour
          step={APP_TOUR_STEPS[tourStep]}
          stepNumber={tourStep + 1}
          totalSteps={APP_TOUR_STEPS.length}
          onBack={() => goToTourStep(tourStep - 1)}
          onNext={() => goToTourStep(tourStep + 1)}
          onSkip={finishTour}
        />
      )}
      {toast && (
        <div className={`toast ${toastTone}`} role={toastTone === "warning" ? "alert" : "status"}>
          <span className={`toast-check ${toastTone}`}>
            {toastTone === "warning" ? <AlertTriangle size={14} /> : <Check size={14} />}
          </span>
          {toast}
        </div>
      )}
    </div>
  );
}

function ReportEmailSettingsModal({ email, enabled, frequency, onClose, onSave }) {
  const [emailEnabled, setEmailEnabled] = useState(enabled);
  const [emailFrequency, setEmailFrequency] = useState(frequency);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    await onSave(emailEnabled, emailFrequency);
    setIsSaving(false);
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal report-email-modal" role="dialog" aria-modal="true" aria-labelledby="report-email-title">
        <form onSubmit={handleSubmit}>
          <div className="modal-header">
            <div>
              <span className="eyebrow">EMAIL SUMMARY</span>
              <h2 id="report-email-title">Financial reports</h2>
            </div>
            <button type="button" className="modal-close" onClick={onClose} aria-label="Close report settings"><X size={16} /></button>
          </div>
          <div className="modal-body">
            <p className="report-email-description">
              Send a plain-text cash-flow summary to <strong>{email}</strong>.
            </p>
            <label className="person-transfer-toggle recurring-reminder-toggle">
              <input
                type="checkbox"
                checked={emailEnabled}
                onChange={(event) => setEmailEnabled(event.target.checked)}
              />
              <span>Mail me financial reports</span>
            </label>
            <label className="form-label">
              Report frequency
              <select value={emailFrequency} onChange={(event) => setEmailFrequency(event.target.value)} disabled={!emailEnabled}>
                <option value="weekly">Weekly — every Monday</option>
                <option value="monthly">Monthly — on the 1st</option>
              </select>
            </label>
          </div>
          <div className="modal-footer">
            <span><span className="private-dot" /> Sent securely by Ledgerly</span>
            <button type="button" className="secondary-button" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button type="submit" className="primary-button" disabled={isSaving}>
              {isSaving ? "Saving…" : "Save preference"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function MonthlyWrapModal({ period, summary, currency, onClose }) {
  const topCategory = summary.topCategory;
  const biggestExpense = summary.biggestExpense;
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState("forward");
  const touchStartX = useRef(null);
  const topCategoryIcon = topCategory ? categoryIcons[topCategory.name] ?? BarChart3 : BarChart3;
  const biggestExpenseIcon = biggestExpense ? categoryIcons[biggestExpense.category] ?? Wallet : Wallet;
  const slides = [
    {
      label: "Net cash flow",
      value: `${summary.net >= 0 ? "+" : "−"}${formatCurrency(Math.abs(summary.net), currency)}`,
      detail: "Income after spending and investment contributions.",
      Icon: Wallet,
      tone: summary.net >= 0 ? "positive" : "negative",
    },
    {
      label: "Income",
      value: formatCurrency(summary.income, currency),
      detail: "The money that came in.",
      Icon: ArrowDownLeft,
      tone: "income",
    },
    {
      label: "Spending",
      value: formatCurrency(summary.spending, currency),
      detail: "Your total recorded expenses.",
      Icon: ArrowUpRight,
      tone: "spending",
    },
    {
      label: "Invested",
      value: formatCurrency(summary.investments, currency),
      detail: "Contributions you made toward investments.",
      Icon: BarChart3,
      tone: "invested",
    },
    {
      label: "Top spending category",
      value: topCategory?.name ?? "No spending yet",
      detail: topCategory ? `${formatCurrency(topCategory.amount, currency)} spent here.` : "No expenses were recorded this month.",
      Icon: topCategoryIcon,
      tone: "category",
    },
    {
      label: "Biggest expense",
      value: biggestExpense?.name ?? "No expenses yet",
      detail: biggestExpense ? formatCurrency(biggestExpense.amount, currency) : "No expenses were recorded this month.",
      Icon: biggestExpenseIcon,
      tone: "expense",
    },
    {
      label: "Top 5 by category",
      categories: summary.topCategories,
      Icon: BarChart3,
      tone: "categories",
    },
  ];
  const activeSlide = slides[activeIndex];

  function showCard(nextIndex) {
    if (nextIndex < 0 || nextIndex >= slides.length || nextIndex === activeIndex) return;
    setDirection(nextIndex > activeIndex ? "forward" : "backward");
    setActiveIndex(nextIndex);
  }

  function handleTouchEnd(event) {
    if (touchStartX.current === null) return;
    const distance = event.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(distance) > 45) showCard(activeIndex + (distance < 0 ? 1 : -1));
  }

  return (
    <div className="modal-backdrop monthly-wrap-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="monthly-wrap-modal" role="dialog" aria-modal="true" aria-labelledby="monthly-wrap-title">
        <button className="monthly-wrap-close" onClick={onClose} aria-label="Close monthly wrap"><X size={18} /></button>
        <div className="monthly-wrap-hero">
          <span className="monthly-wrap-eyebrow">
            <img className="monthly-wrap-brand-icon" src="/icon.svg" alt="" />
            <Sparkles size={14} /> LEDGERLY MONEY WRAPPED
          </span>
          <h2 id="monthly-wrap-title">{period.label}, wrapped.</h2>
          <p>Your month in money, with all the highlights.</p>
        </div>
        <div className="monthly-wrap-content">
          <article
            className={`monthly-wrap-slide ${direction} ${activeSlide.tone}`}
            key={activeSlide.label}
            aria-live="polite"
            onTouchStart={(event) => { touchStartX.current = event.changedTouches[0].clientX; }}
            onTouchEnd={handleTouchEnd}
          >
            <span className="monthly-wrap-slide-icon"><activeSlide.Icon size={23} /></span>
            <span className="monthly-wrap-slide-label">{activeSlide.label}</span>
            {activeSlide.categories ? (
              activeSlide.categories.length > 0 ? (
                <ol className="monthly-wrap-category-list" aria-label="Top spending categories">
                  {activeSlide.categories.map((category, index) => (
                    <li className="monthly-wrap-category-row" key={category.name}>
                      <span className="monthly-wrap-category-rank">{index + 1}</span>
                      <div className="monthly-wrap-category-details">
                        <div className="monthly-wrap-category-heading">
                          <span>{category.name}</span>
                          <strong>{formatCurrency(category.amount, currency)}</strong>
                        </div>
                        <div className="monthly-wrap-category-track">
                          <span style={{ width: `${activeSlide.categories[0].amount > 0 ? (category.amount / activeSlide.categories[0].amount) * 100 : 0}%` }} />
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="monthly-wrap-category-empty">No expenses were recorded this month.</p>
              )
            ) : (
              <>
                <strong className="monthly-wrap-slide-value">{activeSlide.value}</strong>
                <p>{activeSlide.detail}</p>
              </>
            )}
          </article>
          <div className="monthly-wrap-progress" role="group" aria-label="Monthly wrap cards">
            {slides.map((slide, index) => (
              <button
                key={slide.label}
                className={index === activeIndex ? "active" : ""}
                onClick={() => showCard(index)}
                aria-label={`View ${slide.label} card`}
                aria-current={index === activeIndex ? "step" : undefined}
              />
            ))}
          </div>
          <div className="monthly-wrap-controls">
            <button className="secondary-button" onClick={() => showCard(activeIndex - 1)} disabled={activeIndex === 0}>
              <ChevronLeft size={15} /> Previous
            </button>
            <span>{activeIndex + 1} / {slides.length}</span>
            {activeIndex === slides.length - 1 ? (
              <button className="primary-button" onClick={onClose}>Done</button>
            ) : (
              <button className="primary-button" onClick={() => showCard(activeIndex + 1)}>
                Next <ChevronRight size={15} />
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, children }) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}

function RangeSelect({ range, setRange, customDateRange, setCustomDateRange }) {
  return (
    <div className="date-range-filter">
      <label className="range-select">
        <CalendarDays size={15} />
        <select value={range} onChange={(event) => setRange(event.target.value)} aria-label="Select date range">
          {["30 days", "90 days", "This year", "All time", "Custom"].map((item) => <option key={item}>{item}</option>)}
        </select>
        <ChevronDown size={14} />
      </label>
      {range === "Custom" && (
        <div className="custom-date-range" role="group" aria-label="Custom date range">
          <label><span>From</span><input type="date" value={customDateRange.start} max={customDateRange.end || undefined} onChange={(event) => setCustomDateRange((current) => ({ ...current, start: event.target.value }))} aria-label="From date" /></label>
          <label><span>To</span><input type="date" value={customDateRange.end} min={customDateRange.start || undefined} onChange={(event) => setCustomDateRange((current) => ({ ...current, end: event.target.value }))} aria-label="To date" /></label>
        </div>
      )}
    </div>
  );
}

function OverviewPage({ currency, totals, monthlyData, expenseCategories, biggestCategory, expenseChange, transactions, range, setRange, customDateRange, setCustomDateRange, dateRangeBounds, onAdd, onNavigate, onExport, onEdit, onGenerateReport }) {
  const dateTimeline = formatDateRangeLabel(dateRangeBounds);
  return (
    <>
      <PageHeading eyebrow="YOUR MONEY, IN FOCUS" title="Overview" description="Income, spending, and investments.">
        <button type="button" className="secondary-button" onClick={onGenerateReport}><FileText size={15} /> Generate report</button>
        <RangeSelect range={range} setRange={setRange} customDateRange={customDateRange} setCustomDateRange={setCustomDateRange} />
      </PageHeading>

      <section className="summary-grid" aria-label="Financial summary">
        <SummaryCard title="Total income" amount={totals.income} currency={currency} icon={ArrowDownLeft} tone="green" footnote="Money in" />
        <SummaryCard title="Total spending" amount={totals.expenses} currency={currency} icon={ArrowUpRight} tone="coral" footnote="Money out" change={expenseChange} />
        <SummaryCard title="Invested" amount={totals.investments} currency={currency} icon={BarChart3} tone="purple" footnote="Building your future" />
        <SummaryCard title="Net cash flow" amount={totals.net} currency={currency} icon={Wallet} tone="blue" footnote="Income − spending − investing" />
      </section>

      <section className="insight-strip">
        <span className="insight-sparkle"><Sparkles size={16} /></span>
        <div className="insight-copy"><strong>Your money has a story.</strong><span>{biggestCategory ? `${biggestCategory.name} is your biggest spending category at ${formatCurrency(biggestCategory.value, currency)} ${dateTimeline}.` : "Add a few transactions and your personal spending insights will show up here."}</span></div>
        <button onClick={() => onNavigate("Analytics")}>See insights <ArrowUpRight size={15} /></button>
      </section>

      <div className="dashboard-grid">
        <section className="panel trend-panel">
          <div className="panel-heading">
            <div><h2>Money over time</h2><p>Your income, spending, and investments</p></div>
            <button className="subtle-select" onClick={() => onNavigate("Analytics")}>Last 6 months <ChevronDown size={14} /></button>
          </div>
          <div className="chart-legend">
            <span><i className="legend-dot income-dot" /> Income</span>
            <span><i className="legend-dot expense-dot" /> Spending</span>
            <span><i className="legend-dot investment-dot" /> Investing</span>
          </div>
          <div className="trend-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyData} margin={{ top: 8, right: 6, left: -13, bottom: 0 }}>
                <defs>
                  <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#65a986" stopOpacity={0.17} /><stop offset="95%" stopColor="#65a986" stopOpacity={0} /></linearGradient>
                  <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ed917d" stopOpacity={0.14} /><stop offset="95%" stopColor="#ed917d" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#edf0ed" strokeDasharray="3 4" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#59655c", fontSize: 12 }} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "#59655c", fontSize: 12 }} tickFormatter={(value) => formatCurrency(value, currency, true)} />
                <Tooltip content={<ChartTooltip currency={currency} />} />
                <Area type="monotone" dataKey="income" name="Income" stroke="#62a783" strokeWidth={2.4} fill="url(#incomeFill)" activeDot={{ r: 4, strokeWidth: 0 }} />
                <Area type="monotone" dataKey="expenses" name="Spending" stroke="#e98e7b" strokeWidth={2.4} fill="url(#expenseFill)" activeDot={{ r: 4, strokeWidth: 0 }} />
                <Area type="monotone" dataKey="investments" name="Investing" stroke="#9886ca" strokeWidth={2} fill="transparent" activeDot={{ r: 4, strokeWidth: 0 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel category-panel">
          <div className="panel-heading"><div><h2>Where it goes</h2><p>Spending by category</p></div><button className="icon-button more-button" aria-label="More category options"><MoreHorizontal size={19} /></button></div>
          {expenseCategories.length ? (
            <>
              <div className="donut-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={expenseCategories} dataKey="value" nameKey="name" innerRadius={62} outerRadius={83} paddingAngle={3} stroke="none">
                      {expenseCategories.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip currency={currency} />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-center"><span>total spent</span><strong>{formatCurrency(totals.expenses, currency, true)}</strong></div>
              </div>
              <div className="category-legend">
                {expenseCategories.slice(0, 4).map((category) => (
                  <div className="category-legend-row" key={category.name}>
                    <span><i className="legend-dot" style={{ backgroundColor: category.color }} />{category.name}</span>
                    <strong>{formatCurrency(category.value, currency, true)}</strong>
                  </div>
                ))}
                {expenseCategories.length > 4 && <button className="view-categories" onClick={() => onNavigate("Analytics")}>+ {expenseCategories.length - 4} more categories</button>}
              </div>
            </>
          ) : <EmptyChart onAdd={onAdd} />}
        </section>
      </div>

      <section className="panel transactions-panel">
        <div className="panel-heading transaction-heading">
          <div><h2>Recent transactions</h2><p>Your latest money moves</p></div>
          <button className="text-button" onClick={() => onNavigate("Transactions")}>View all <ArrowUpRight size={15} /></button>
        </div>
        {transactions.length ? (
          <TransactionTable transactions={transactions.slice(0, 5)} currency={currency} onEdit={onEdit} compact />
        ) : <EmptyTransactions onAdd={onAdd} />}
        <div className="transaction-footer">
          <span>Showing {Math.min(transactions.length, 5)} of {transactions.length} transactions</span>
          <button className="export-button" onClick={onExport}><Download size={14} /> Export CSV</button>
        </div>
      </section>
    </>
  );
}

function SummaryCard({ title, amount, currency, icon: Icon, tone, footnote, change, isPercent = false }) {
  return (
    <article className="summary-card">
      <div className="summary-top"><span>{title}</span><span className={`summary-icon ${tone}`}><Icon size={17} strokeWidth={2} /></span></div>
      <div className="summary-amount">{isPercent ? `${amount.toFixed(0)}%` : formatCurrency(amount, currency)}</div>
      <div className="summary-footnote">
        {change !== undefined && change !== null ? (
          <span className={`change-pill ${change <= 0 ? "positive" : "negative"}`}>{change <= 0 ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />}{Math.abs(change).toFixed(0)}%</span>
        ) : <span className={`footnote-dot ${tone}`} />}
        <span>{change !== undefined && change !== null ? "vs. last month" : footnote}</span>
      </div>
    </article>
  );
}

function ChartTooltip({ active, payload, label, currency }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      {label && <strong className="tooltip-label">{label}</strong>}
      {payload.map((item) => (
        <div key={item.name} className="tooltip-row"><span><i className="legend-dot" style={{ backgroundColor: item.color }} />{item.name}</span><strong>{formatCurrency(item.value, currency)}</strong></div>
      ))}
    </div>
  );
}

function EmptyChart({ onAdd }) {
  return <div className="empty-chart"><div className="empty-chart-icon"><BarChart3 size={22} /></div><strong>Nothing to chart yet</strong><span>Add an expense to see your spending breakdown.</span><button onClick={onAdd}>Add transaction <Plus size={14} /></button></div>;
}

function EmptyTransactions({ onAdd }) {
  return <div className="empty-transactions"><div className="empty-chart-icon"><ArrowLeftRight size={21} /></div><strong>Your money story starts here</strong><span>Log your first transaction to see it appear in your ledger.</span><button className="primary-button" onClick={onAdd}><Plus size={16} /> Add your first transaction</button></div>;
}

function TransactionsPage({ transactions, currency, range, setRange, customDateRange, setCustomDateRange, search, setSearch, typeFilter, setTypeFilter, categoryFilter, setCategoryFilter, categories, onAdd, onExport, onEdit, onImportPayslip }) {
  const uniqueCategories = [...new Set(categories)];
  return (
    <>
      <PageHeading eyebrow="YOUR LEDGER" title="Transactions" description="Every dollar, accounted for.">
        <div className="heading-actions">
          <button type="button" className="secondary-button" onClick={onImportPayslip}><FileText size={16} /> Import payslip</button>
          <button type="button" className="secondary-button" onClick={onExport}><Download size={16} /> Export CSV</button>
        </div>
      </PageHeading>
      <section className="panel all-transactions-panel">
        <div className="transaction-toolbar">
          <div className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search transactions..." aria-label="Search transactions" />{search && <button onClick={() => setSearch("")} aria-label="Clear search"><X size={15} /></button>}</div>
          <div className="filter-controls">
            <label className="filter-select"><Filter size={15} /><select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filter by transaction type">{["All types", "Expense", "Income", "Investment"].map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={13} /></label>
            <label className="filter-select category-filter"><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label="Filter by category">{["All categories", ...uniqueCategories].map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={13} /></label>
            <RangeSelect range={range} setRange={setRange} customDateRange={customDateRange} setCustomDateRange={setCustomDateRange} />
          </div>
        </div>
        {transactions.length ? <TransactionTable transactions={transactions} currency={currency} onEdit={onEdit} /> : (
          <div className="empty-transactions"><div className="empty-chart-icon"><Search size={20} /></div><strong>No transactions found</strong><span>Try changing your search or filters, or add a new transaction.</span><button className="primary-button" onClick={onAdd}><Plus size={16} /> Add transaction</button></div>
        )}
        <div className="transaction-footer"><span>{transactions.length} transaction{transactions.length === 1 ? "" : "s"}</span><button className="export-button" onClick={onExport}><Download size={14} /> Export CSV</button></div>
      </section>
    </>
  );
}

function PaymentMethodField({ label = "Payment method", value, onChange, optional = false, placeholder }) {
  const optionsId = useId();
  return (
    <label className="form-label">
      {label} {optional && <span className="optional-label">Optional</span>}
      <input list={optionsId} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
      <datalist id={optionsId}>
        {PAYMENT_METHOD_OPTIONS.map((method) => <option key={method} value={method} />)}
      </datalist>
    </label>
  );
}

function RecurringExpensesPage({ expenses, currency, onAdd, onEdit, onDelete, onRecordPayment }) {
  const today = toDateInput(new Date());
  const todayDate = new Date(`${today}T00:00:00`);
  const visibleExpenses = expenses.filter((expense) => {
    const dueDate = new Date(`${expense.dueDate}T00:00:00`);
    const daysUntilDue = Math.round((dueDate - todayDate) / 86400000);
    return Number.isFinite(daysUntilDue) && daysUntilDue <= 3;
  });
  return (
    <>
      <PageHeading eyebrow="BILLS & SUBSCRIPTIONS" title="Recurring expenses" description="Keep regular bills on schedule and record each payment in your ledger.">
        <button type="button" className="primary-button" onClick={onAdd}><Plus size={16} /> Add recurring expense</button>
      </PageHeading>
      {visibleExpenses.length ? (
        <section className="recurring-expense-grid">
          {visibleExpenses.map((expense) => {
            const isDue = expense.dueDate <= today;
            return (
              <article className={`panel recurring-expense-card ${isDue ? "due" : ""}`} key={expense.id}>
                <div className="recurring-expense-heading">
                  <div><h2>{expense.name}</h2><span>{expense.category} · {expense.frequency}</span></div>
                  <div className="budget-card-actions">
                    <button className="icon-button" onClick={() => onEdit(expense)} aria-label={`Edit ${expense.name}`} title="Edit recurring expense"><Pencil size={15} /></button>
                    <button className="icon-button" onClick={() => { if (window.confirm(`Delete recurring expense “${expense.name}”?`)) onDelete(expense.id); }} aria-label={`Delete ${expense.name}`} title="Delete recurring expense"><Trash2 size={15} /></button>
                  </div>
                </div>
                <strong className="recurring-expense-amount">{formatCurrency(Math.max(0, expense.amount - (expense.carryForward ?? 0)), currency)}</strong>
                {(expense.carryForward ?? 0) > 0 && <p className="recurring-next-label">Next amount after credit · {formatCurrency(expense.amount - expense.carryForward, currency)} <span>({formatCurrency(expense.carryForward, currency)} carried forward)</span></p>}
                <p className={isDue ? "recurring-due-label" : "recurring-next-label"}>
                  {isDue ? `Due ${formatDate(expense.dueDate)} · payment not recorded` : `Next due ${formatDate(expense.dueDate)}`}
                </p>
                {expense.emailReminder && <span className="recurring-email-hint">Email reminder enabled</span>}
                <button type="button" className="primary-button" onClick={() => onRecordPayment(expense)}><Check size={15} /> Record payment</button>
              </article>
            );
          })}
        </section>
      ) : (
        <div className="panel planning-empty">
          <div className="empty-chart-icon"><CalendarDays size={20} /></div>
          <strong>{expenses.length ? "No recurring expenses due soon" : "No recurring expenses yet"}</strong>
          <span>{expenses.length ? "Recurring expense cards appear three days before they are due and stay visible until paid." : "Add rent, subscriptions, or regular bills to get due-date reminders and record payments quickly."}</span>
          {!expenses.length && <button type="button" className="primary-button" onClick={onAdd}><Plus size={15} /> Add recurring expense</button>}
        </div>
      )}
    </>
  );
}

function RecurringExpenseModal({ expense, categories, onClose, onSave }) {
  const [name, setName] = useState(expense.name ?? "");
  const [category, setCategory] = useState(expense.category ?? categories[0] ?? "Other");
  const [amount, setAmount] = useState(expense.amount ? String(expense.amount) : "");
  const [frequency, setFrequency] = useState(expense.frequency ?? "monthly");
  const [dueDate, setDueDate] = useState(expense.dueDate ?? toDateInput(new Date()));
  const [paymentMethod, setPaymentMethod] = useState(expense.paymentMethod ?? "");
  const [note, setNote] = useState(expense.note ?? "");
  const [emailReminder, setEmailReminder] = useState(expense.emailReminder ?? true);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (isSaving) return;
    const numericAmount = Number(amount);
    if (!name.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0 || !dueDate) {
      setError("Enter a name, a valid amount, and the next due date.");
      return;
    }
    setIsSaving(true);
    try {
      await onSave({
        id: expense.id ?? crypto.randomUUID(),
        name: name.trim(),
        category,
        amount: numericAmount,
        frequency,
        dueDate,
        carryForward: expense.carryForward ?? 0,
        paymentMethod: paymentMethod.trim(),
        note: note.trim(),
        emailReminder,
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="transaction-modal planning-modal" role="dialog" aria-modal="true" aria-labelledby="recurring-expense-title">
        <div className="modal-heading">
          <div><span className="eyebrow">BILLS & SUBSCRIPTIONS</span><h2 id="recurring-expense-title">{expense.id ? "Edit recurring expense" : "Add recurring expense"}</h2><p>Record a payment to create a transaction and move the due date forward.</p></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>
        <form onSubmit={submit}>
          <label className="form-label">Expense name<input autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(""); }} placeholder="e.g. Rent or internet" /></label>
          <div className="form-row">
            <label className="form-label">Category<select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label className="form-label">Amount<input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => { setAmount(event.target.value); setError(""); }} placeholder="0.00" /></label>
          </div>
          <div className="form-row">
            <label className="form-label">Frequency<select value={frequency} onChange={(event) => setFrequency(event.target.value)}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
            <label className="form-label">Next due date<input type="date" value={dueDate} onChange={(event) => { setDueDate(event.target.value); setError(""); }} required /></label>
          </div>
          <PaymentMethodField label="Usual payment method" value={paymentMethod} onChange={setPaymentMethod} optional placeholder="Choose or enter a method" />
          <label className="form-label">Note <span className="optional-label">Optional</span><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional details" /></label>
          <label className="person-transfer-toggle recurring-reminder-toggle"><input type="checkbox" checked={emailReminder} onChange={(event) => setEmailReminder(event.target.checked)} /><span>Email me if this payment is still unpaid on its due date</span></label>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-footer">
            <span><span className="private-dot" />Saved to your account</span>
            <button type="button" className="secondary-button" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button type="submit" className="primary-button" disabled={isSaving}>{isSaving ? "Saving…" : <><Check size={15} /> Save expense</>}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function RecurringPaymentModal({ expense, currency, onClose, onSave }) {
  const [amount, setAmount] = useState(String(Math.max(0.01, expense.amount - (expense.carryForward ?? 0))));
  const [cost, setCost] = useState("");
  const [date, setDate] = useState(toDateInput(new Date()));
  const [paymentMethod, setPaymentMethod] = useState(expense.paymentMethod ?? "");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState(expense.note ?? "");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (isSaving) return;
    const numericAmount = Number(amount);
    const numericCost = cost.trim() === "" ? 0 : Number(cost);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Enter a payment amount greater than zero.");
      return;
    }
    if (!Number.isFinite(numericCost) || numericCost < 0) {
      setError("Enter a valid transaction cost.");
      return;
    }
    setIsSaving(true);
    try {
      const allocations = allocateCostAcrossPayments(numericCost, [{ amount: numericAmount, date }]);
      await onSave({
        recurringExpenseId: expense.id,
        amount: numericAmount,
        allocations: allocations.map((allocation) => ({
          id: crypto.randomUUID(),
          recurringExpenseId: expense.id,
          amount: allocation.amount,
          cost: allocation.cost,
          date: allocation.date,
          paymentMethod: paymentMethod.trim(),
          reference: reference.trim(),
          note: note.trim(),
        })),
        paymentMethod: paymentMethod.trim(),
        reference: reference.trim(),
        note: note.trim(),
      });
    } catch (submitError) {
      setError(submitError.message || "Could not split this payment.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="transaction-modal planning-modal" role="dialog" aria-modal="true" aria-labelledby="recurring-payment-title">
        <div className="modal-heading">
          <div><span className="eyebrow">RECURRING PAYMENT</span><h2 id="recurring-payment-title">Record {expense.name}</h2><p>Next due {formatDate(expense.dueDate)} · {expense.frequency}</p></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="form-row">
            <label className="form-label">Amount <span className="field-currency">{currency}</span><input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => { setAmount(event.target.value); setError(""); }} /></label>
            <label className="form-label">Transaction cost <span className="optional-label">Optional · {currency}</span><input type="number" min="0" step="0.01" value={cost} onChange={(event) => { setCost(event.target.value); setError(""); }} placeholder="0.00" /></label>
          </div>
          <label className="form-label">Payment date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
          <div className="form-row">
            <PaymentMethodField value={paymentMethod} onChange={setPaymentMethod} placeholder="Choose or enter a method" />
            <label className="form-label">Transaction reference<input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Receipt or confirmation number" /></label>
          </div>
          <label className="form-label">Note <span className="optional-label">Optional</span><input value={note} onChange={(event) => setNote(event.target.value)} /></label>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-footer">
            <span><span className="private-dot" />Saved to your account</span>
            <button type="button" className="secondary-button" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button type="submit" className="primary-button" disabled={isSaving}>{isSaving ? "Saving…" : <><Check size={15} /> Record payment</>}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function BudgetsPage({ budgets, categories, currency, onAdd, onEdit, onDelete }) {
  const monthLabel = new Date().toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const warningBudgets = budgets.filter((budget) => budget.spent / budget.limit >= 0.8);
  const hasExceededBudget = warningBudgets.some((budget) => budget.spent > budget.limit);

  return (
    <>
      <PageHeading eyebrow="SPENDING PLAN" title="Budgets" description={`Monthly category limits for ${monthLabel}.`}>
        <button className="primary-button" onClick={onAdd} disabled={!categories.length}>
          <Plus size={16} /> Add budget
        </button>
      </PageHeading>
      {warningBudgets.length > 0 && (
        <section className={`budget-warning-panel ${hasExceededBudget ? "over-limit" : "near-limit"}`} role="status">
          <AlertTriangle size={17} />
          <div>
            <strong>{hasExceededBudget ? "Budget exceeded" : "Budget warning"}</strong>
            <p>
              {warningBudgets.map((budget) => {
                const percent = Math.round((budget.spent / budget.limit) * 100);
                return `${budget.category}: ${percent}%`;
              }).join(" · ")}
            </p>
          </div>
        </section>
      )}
      {budgets.length ? (
        <div className="budget-grid">
          {budgets.map((budget) => {
            const percent = (budget.spent / budget.limit) * 100;
            const fillWidth = Math.min(percent, 100);
            const status = percent > 100 ? "over-limit" : percent >= 80 ? "near-limit" : "";
            const remaining = budget.limit - budget.spent;
            const Icon = categoryIcons[budget.category] ?? Wallet;

            return (
              <article className="panel budget-card" key={budget.id}>
                <div className="budget-card-heading">
                  <span className="budget-category-icon"><Icon size={17} /></span>
                  <div className="budget-category-name">
                    <h2>{budget.category}</h2>
                    <span>Monthly limit</span>
                  </div>
                  {percent >= 80 && (
                    <span className={`budget-status-badge ${status}`}>
                      {percent > 100 ? "Over budget" : percent === 100 ? "Limit reached" : "Approaching"}
                    </span>
                  )}
                  <div className="budget-card-actions">
                    <button className="icon-button" onClick={() => onEdit(budget)} aria-label={`Edit ${budget.category} budget`} title="Edit budget"><Pencil size={15} /></button>
                    <button className="icon-button" onClick={() => onDelete(budget.id)} aria-label={`Delete ${budget.category} budget`} title="Delete budget"><Trash2 size={15} /></button>
                  </div>
                </div>
                <div className="budget-amounts">
                  <strong>{formatCurrency(budget.spent, currency)}</strong>
                  <span>of {formatCurrency(budget.limit, currency)}</span>
                </div>
                <div className="budget-progress" role="progressbar" aria-label={`${budget.category} budget used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(Math.round(percent), 100)}>
                  <span className={status} style={{ width: `${fillWidth}%` }} />
                </div>
                <div className={`budget-card-footer ${status}`}>
                  <span>{remaining < 0 ? `${formatCurrency(Math.abs(remaining), currency)} over budget` : `${formatCurrency(remaining, currency)} remaining`}</span>
                  <strong>{Math.round(percent)}%</strong>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="panel budget-empty">
          <div className="empty-chart-icon"><Wallet size={21} /></div>
          <strong>No budgets set</strong>
          <span>Create a monthly spending limit for an expense category to track how you’re doing.</span>
          {!categories.length && <span>Every expense category already has a budget.</span>}
        </section>
      )}
    </>
  );
}

function BudgetModal({ budget, categories, currency, onClose, onSave }) {
  const [category, setCategory] = useState(budget.category ?? categories[0] ?? "");
  const [limit, setLimit] = useState(budget.limit ? String(budget.limit) : "");
  const [error, setError] = useState("");

  function submit(event) {
    event.preventDefault();
    const numericLimit = Number(limit);
    if (!category) {
      setError("Choose an expense category.");
      return;
    }
    if (!Number.isFinite(numericLimit) || numericLimit <= 0) {
      setError("Enter a spending limit greater than zero.");
      return;
    }

    onSave({
      id: budget.id ?? crypto.randomUUID(),
      category,
      limit: numericLimit,
    });
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="transaction-modal budget-modal" role="dialog" aria-modal="true" aria-labelledby="budget-modal-title">
        <div className="modal-heading">
          <div>
            <span className="eyebrow">MONTHLY SPENDING PLAN</span>
            <h2 id="budget-modal-title">{budget.id ? "Edit budget" : "Set a budget"}</h2>
            <p>Choose an expense category and its monthly limit.</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>
        <form onSubmit={submit}>
          <label className="form-label">Expense category
            <select value={category} onChange={(event) => { setCategory(event.target.value); setError(""); }} required>
              {categories.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="form-label">Monthly spending limit <span className="field-currency">{currency}</span>
            <div className="amount-input-wrap">
              <span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
              <input autoFocus type="number" min="0.01" step="0.01" value={limit} onChange={(event) => { setLimit(event.target.value); setError(""); }} placeholder="0.00" />
            </div>
          </label>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-footer">
            <span><span className="private-dot" />Saved to your account</span>
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary-button"><Check size={15} /> Save budget</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function AppTour({ step, stepNumber, totalSteps, onBack, onNext, onSkip }) {
  const progress = (stepNumber / totalSteps) * 100;

  return (
    <div className="app-tour-backdrop">
      <section className="app-tour-card" role="dialog" aria-modal="true" aria-labelledby="app-tour-title">
        <div className="app-tour-topline">
          <span className="app-tour-label">LEDGERLY TOUR</span>
          <button type="button" className="app-tour-skip" onClick={onSkip}>Skip tour</button>
        </div>
        <div className="app-tour-progress" aria-label={`Step ${stepNumber} of ${totalSteps}`}>
          <span style={{ width: `${progress}%` }} />
        </div>
        <span className="app-tour-step">STEP {stepNumber} OF {totalSteps} · {step.page.toUpperCase()}</span>
        <h2 id="app-tour-title">{step.title}</h2>
        <p>{step.description}</p>
        <div className="app-tour-actions">
          <button type="button" className="secondary-button" onClick={onBack} disabled={stepNumber === 1}>
            <ChevronLeft size={15} /> Back
          </button>
          <button type="button" className="primary-button" onClick={onNext} autoFocus>
            {stepNumber === totalSteps ? "Finish tour" : "Next"}
            {stepNumber !== totalSteps && <ChevronRight size={15} />}
          </button>
        </div>
      </section>
    </div>
  );
}

function NotificationPanel({ reminders, onClose, onDismiss, onAction }) {
  return (
    <section className="notification-panel" id="finance-notification-panel" aria-label="Monthly reminders">
      <div className="notification-panel-heading">
        <div><strong>Monthly reminders</strong><span>Goals, investments, and loans</span></div>
        <button type="button" className="notification-close" onClick={onClose} aria-label="Close reminders"><X size={15} /></button>
      </div>
      {reminders.length ? (
        <div className="notification-list">
          {reminders.map((reminder) => (
            <article className="notification-item" key={reminder.id}>
              <div className="notification-item-topline">
                <span className={`notification-kind ${reminder.kind.toLowerCase()}`}>{reminder.kind}</span>
                <button type="button" className="notification-dismiss" onClick={() => onDismiss(reminder.id)} aria-label={`Dismiss ${reminder.title}`} title="Dismiss reminder"><X size={13} /></button>
              </div>
              <strong className="notification-title">{reminder.title}</strong>
              <p>{reminder.description}</p>
              <button type="button" className="notification-action" onClick={() => onAction(reminder)}>
                {reminder.actionLabel}<ArrowUpRight size={14} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <p className="notification-empty">You’re all caught up for this month.</p>
      )}
    </section>
  );
}

function GoalsPage({ goals, holdings, portfolioSummary, regularSavings, currency, investmentCategories, availableTransactions, onAddGoal, onEditGoal, onMoveGoalToRegularSavings, onArchiveGoal, onContributeGoal, onContributeRegularSaving, onAddRegularSaving, onAddHolding, onEditHolding, onDeleteHolding }) {
  const gain = portfolioSummary.currentValue - portfolioSummary.costBasis;
  const returnPercent = portfolioSummary.costBasis ? (gain / portfolioSummary.costBasis) * 100 : 0;
  const regularSavingsGoals = goals.filter((goal) => goal.isRegularSavings);
  const activeGoals = goals.filter((goal) => !goal.archived && !goal.isRegularSavings)
    .sort((a, b) => (b.current / b.target) - (a.current / a.target));
  const archivedGoals = goals.filter((goal) => goal.archived && !goal.isRegularSavings);

  return (
    <>
      <PageHeading eyebrow="PLAN AHEAD" title="Goals & investments" description="Track progress toward savings goals and follow your investment portfolio." />
      <section className="plan-section">
        <div className="plan-section-heading">
          <div><h2>Savings goals</h2><p>Link investment transactions to track contributions.</p></div>
          <button className="primary-button" onClick={onAddGoal}><Plus size={15} /> Add goal</button>
        </div>
        {activeGoals.length ? (
          <div className="goal-grid">
            {activeGoals.map((goal) => {
              const percent = (goal.current / goal.target) * 100;
              const complete = percent >= 100;
              return (
                <article className="panel goal-card" key={goal.id}>
                  <div className="goal-card-heading">
                    <div className="goal-name"><h3>{goal.name}</h3><span>{complete ? "Goal reached" : "Savings goal"}</span></div>
                    <div className="budget-card-actions">
                      <button className="icon-button" onClick={() => onEditGoal(goal)} aria-label={`Edit ${goal.name} goal`} title="Edit goal"><Pencil size={15} /></button>
                      <button className="icon-button" onClick={() => onArchiveGoal(goal, true)} aria-label={`Archive ${goal.name} goal`} title="Archive goal"><Archive size={15} /></button>
                    </div>
                  </div>
                  <div className="goal-amounts"><strong>{formatCurrency(goal.current, currency)}</strong><span>of {formatCurrency(goal.target, currency)}</span></div>
                  <div className="goal-progress" role="progressbar" aria-label={`${goal.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(Math.round(percent), 100)}>
                    <span className={complete ? "complete" : ""} style={{ width: `${Math.min(percent, 100)}%` }} />
                  </div>
                  <div className={`goal-card-footer ${complete ? "complete" : ""}`}>
                    <span>{complete ? "Target reached" : `${formatCurrency(goal.target - goal.current, currency)} to go`}</span>
                    <strong>{Math.round(percent)}%</strong>
                  </div>
                  {goal.recurringContribution && <p className="goal-recurring-note">Recurring contribution: {formatCurrency(goal.contributionAmount, currency)} · {goal.contributionFrequency}</p>}
                  <button type="button" className="secondary-button goal-contribute-button" onClick={() => onContributeGoal(goal)} disabled={complete}>
                    {goal.recurringContribution ? "Record contribution" : "Contribute"}
                  </button>
                  <button type="button" className="secondary-button goal-convert-button" onClick={() => onMoveGoalToRegularSavings(goal)}>
                    Move to regular savings
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="panel planning-empty">
            <div className="empty-chart-icon"><Sparkles size={20} /></div>
            <strong>No savings goals yet</strong>
            <span>Create a goal and link eligible investment transactions to build progress.</span>
          </div>
        )}
      </section>

      <section className="plan-section">
        <div className="plan-section-heading">
          <div><h2>Regular savings</h2><p>Each card shows the combined contributions for that saving, not individual transactions.</p></div>
          <button className="secondary-button" onClick={onAddRegularSaving}><Plus size={14} /> Add regular saving</button>
        </div>
        {regularSavingsGoals.length || regularSavings.length ? (
          <div className="goal-grid">
            {regularSavingsGoals.map((saving) => (
              <article className="panel goal-card regular-saving-card" key={saving.id}>
                <div className="goal-card-heading">
                  <div className="goal-name"><h3>{saving.name}</h3><span>Regular savings</span></div>
                </div>
                <div className="goal-amounts"><strong>{formatCurrency(saving.current, currency)}</strong><span>saved</span></div>
                <p className="goal-recurring-note">{saving.transactionIds.length} {saving.transactionIds.length === 1 ? "contribution" : "contributions"}</p>
                <button type="button" className="secondary-button goal-contribute-button" onClick={() => onContributeRegularSaving(saving)}>
                  Add contribution
                </button>
              </article>
            ))}
            {regularSavings.length > 0 && (
              <article className="panel goal-card regular-saving-card">
                <div className="goal-card-heading">
                  <div className="goal-name"><h3>General savings</h3><span>Not linked to a goal</span></div>
                </div>
                <div className="goal-amounts"><strong>{formatCurrency(regularSavings.reduce((sum, transaction) => sum + transaction.amount, 0), currency)}</strong><span>saved</span></div>
                <p className="goal-recurring-note">{regularSavings.length} {regularSavings.length === 1 ? "contribution" : "contributions"}</p>
              </article>
            )}
          </div>
        ) : (
          <div className="panel planning-empty">
            <div className="empty-chart-icon"><Wallet size={20} /></div>
            <strong>No regular savings yet</strong>
            <span>Add an Investment and leave its goal set to No goal, or move an existing goal here.</span>
          </div>
        )}
      </section>

      {archivedGoals.length > 0 && (
        <section className="plan-section">
          <div className="plan-section-heading"><div><h2>Archived goals</h2><p>Completed goals you’ve put away.</p></div></div>
          <div className="goal-grid">
            {archivedGoals.map((goal) => (
              <article className="panel goal-card archived-goal-card" key={goal.id}>
                <div className="goal-card-heading">
                  <div className="goal-name"><h3>{goal.name}</h3><span>Archived · {Math.round((goal.current / goal.target) * 100)}% achieved</span></div>
                  <div className="budget-card-actions">
                    <button className="icon-button" onClick={() => onArchiveGoal(goal, false)} aria-label={`Restore ${goal.name} goal`} title="Restore goal"><ArchiveRestore size={15} /></button>
                  </div>
                </div>
                <div className="goal-amounts"><strong>{formatCurrency(goal.current, currency)}</strong><span>of {formatCurrency(goal.target, currency)}</span></div>
                <button type="button" className="secondary-button goal-convert-button" onClick={() => onMoveGoalToRegularSavings(goal)}>
                  Move to regular savings
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="plan-section">
        <div className="plan-section-heading">
          <div><h2>Investment portfolio</h2><p>Record holdings and update current values to track performance.</p></div>
          <button className="primary-button" onClick={onAddHolding}><Plus size={15} /> Add holding</button>
        </div>
        <div className="portfolio-summary">
          <article className="panel portfolio-metric"><span>Purchase cost</span><strong>{formatCurrency(portfolioSummary.costBasis, currency)}</strong></article>
          <article className="panel portfolio-metric"><span>Current value</span><strong>{formatCurrency(portfolioSummary.currentValue, currency)}</strong></article>
          <article className={`panel portfolio-metric ${gain >= 0 ? "positive" : "negative"}`}>
            <span>Total return</span>
            <strong>{gain >= 0 ? "+" : "−"}{formatCurrency(Math.abs(gain), currency)}</strong>
            <small>{gain >= 0 ? "+" : ""}{returnPercent.toFixed(1)}%</small>
          </article>
        </div>
        {holdings.length ? (
          <div className="holding-grid">
            {holdings.map((holding) => {
              const holdingGain = holding.currentValue - holding.costBasis;
              const holdingReturn = (holdingGain / holding.costBasis) * 100;
              const Icon = categoryIcons[holding.category] ?? BarChart3;
              return (
                <article className="panel holding-card" key={holding.id}>
                  <div className="holding-card-heading">
                    <span className="holding-icon"><Icon size={17} /></span>
                    <div className="holding-name"><h3>{holding.name}</h3><span>{holding.symbol ? `${holding.symbol} · ` : ""}{holding.category}</span></div>
                    <div className="budget-card-actions">
                      <button className="icon-button" onClick={() => onEditHolding(holding)} aria-label={`Edit ${holding.name} holding`} title="Edit holding"><Pencil size={15} /></button>
                      <button className="icon-button" onClick={() => onDeleteHolding(holding.id)} aria-label={`Delete ${holding.name} holding`} title="Delete holding"><Trash2 size={15} /></button>
                    </div>
                  </div>
                  <div className="holding-units">{holding.units.toLocaleString()} units</div>
                  <div className="holding-values">
                    <div><span>Purchase cost</span><strong>{formatCurrency(holding.costBasis, currency)}</strong></div>
                    <div><span>Current value</span><strong>{formatCurrency(holding.currentValue, currency)}</strong></div>
                  </div>
                  <div className={`holding-return ${holdingGain >= 0 ? "positive" : "negative"}`}>
                    <span>{holdingGain >= 0 ? "Gain" : "Loss"}</span>
                    <strong>{holdingGain >= 0 ? "+" : "−"}{formatCurrency(Math.abs(holdingGain), currency)} ({holdingReturn >= 0 ? "+" : ""}{holdingReturn.toFixed(1)}%)</strong>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="panel planning-empty">
            <div className="empty-chart-icon"><BarChart3 size={20} /></div>
            <strong>No holdings tracked</strong>
            <span>Add a holding with its purchase cost and current value. Update the value whenever you want a refreshed portfolio view.</span>
          </div>
        )}
      </section>
    </>
  );
}

function getDebtOutstanding(debt) {
  const principalCents = Math.round(debt.principal * 100);
  const paidCents = (debt.payments ?? []).reduce((sum, payment) => sum + Math.round(payment.principalAmount * 100), 0);
  return Math.max(0, principalCents - paidCents) / 100;
}

function getOutstandingScheduledInterest(debt) {
  const hasSchedule = Number.isInteger(debt.termMonths)
    && debt.termMonths > 0
    && debt.annualInterestRate !== null
    && debt.dueDate
    && debt.amortizationMethod;
  if (!hasSchedule) return null;

  const schedule = createAmortizationSchedule({
    principal: debt.principal,
    annualInterestRate: debt.annualInterestRate,
    termMonths: debt.termMonths,
    maturityDate: debt.dueDate,
    method: debt.amortizationMethod,
  });
  const scheduledInterestCents = schedule.reduce((sum, installment) => sum + Math.round(installment.interestAmount * 100), 0);
  const paidInterestCents = (debt.payments ?? []).reduce((sum, payment) => sum + Math.round(payment.interestAmount * 100), 0);
  return Math.max(0, scheduledInterestCents - paidInterestCents) / 100;
}

function DebtsPage({ debts, currency, onAdd, onEdit, onRecordPayment }) {
  const borrowed = debts.filter((debt) => debt.direction === "Borrowed");
  const lent = debts.filter((debt) => debt.direction === "Lent");
  const outstandingFor = (items) => items.reduce((sum, debt) => sum + getDebtOutstanding(debt), 0);
  const outstandingInterestFor = (items) => items.reduce((sum, debt) => sum + (getOutstandingScheduledInterest(debt) ?? 0), 0);
  const interestFor = (items) => items.reduce(
    (sum, debt) => sum + (debt.payments ?? []).reduce((paymentSum, payment) => paymentSum + payment.interestAmount, 0),
    0,
  );
  const openDebts = debts.filter((debt) => getDebtOutstanding(debt) > 0);
  const settledDebts = debts.filter((debt) => getDebtOutstanding(debt) === 0);

  function renderDebtCard(debt) {
    const outstanding = getDebtOutstanding(debt);
    const principalPaid = debt.principal - outstanding;
    const payments = debt.payments ?? [];
    const percentPaid = debt.principal ? Math.min((principalPaid / debt.principal) * 100, 100) : 0;
    const borrowedMoney = debt.direction === "Borrowed";
    const interestTotal = payments.reduce((sum, payment) => sum + payment.interestAmount, 0);
    const outstandingInterest = getOutstandingScheduledInterest(debt);
    const hasSchedule = Number.isInteger(debt.termMonths)
      && debt.termMonths > 0
      && debt.annualInterestRate !== null
      && debt.dueDate
      && debt.amortizationMethod;
    const schedule = hasSchedule ? createAmortizationSchedule({
      principal: debt.principal,
      annualInterestRate: debt.annualInterestRate,
      termMonths: debt.termMonths,
      maturityDate: debt.dueDate,
      method: debt.amortizationMethod,
    }) : [];
    const paymentsByInstallment = new Map();
    payments.filter((payment) => Number.isInteger(payment.installmentNumber)).forEach((payment) => {
      const current = paymentsByInstallment.get(payment.installmentNumber) ?? {
        principalAmount: 0,
        interestAmount: 0,
        latestDate: payment.date,
        totalAmount: 0,
      };
      current.principalAmount += payment.principalAmount;
      current.interestAmount += payment.interestAmount;
      current.totalAmount += payment.principalAmount + payment.interestAmount;
      if (payment.date > current.latestDate) current.latestDate = payment.date;
      paymentsByInstallment.set(payment.installmentNumber, current);
    });

    return (
      <article className="panel debt-card" key={debt.id}>
        <div className="debt-card-heading">
          <span className={`debt-icon ${borrowedMoney ? "borrowed" : "lent"}`}><ArrowLeftRight size={17} /></span>
          <div className="debt-name"><h3>{debt.name}</h3><span>{debt.loanType} · {borrowedMoney ? "You owe" : "Owed to you"} · {debt.counterparty}</span></div>
          <span className={`debt-status ${outstanding ? "open" : "settled"}`}>{outstanding ? "Open" : "Settled"}</span>
          <button type="button" className="icon-button" onClick={() => onEdit(debt)} aria-label={`Edit ${debt.name} loan details`} title="Edit loan details"><Pencil size={14} /></button>
        </div>
        <div className="debt-balance">
          <span>Outstanding principal</span>
          <strong>{formatCurrency(outstanding, currency)}</strong>
        </div>
        <div className="debt-progress-label"><span>Principal cleared</span><strong>{Math.round(percentPaid)}% cleared</strong></div>
        <div className="debt-progress" role="progressbar" aria-label={`${debt.name} principal repaid`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percentPaid)}>
          <span style={{ width: `${percentPaid}%` }} />
        </div>
        <div className="debt-interest-outstanding">
          <span>Interest outstanding <small>Projected, includes future installments</small></span>
          <strong>{outstandingInterest === null ? "Schedule needed" : formatCurrency(outstandingInterest, currency)}</strong>
        </div>
        <div className="debt-details">
          <span>{formatCurrency(principalPaid, currency)} of {formatCurrency(debt.principal, currency)} principal {borrowedMoney ? "repaid" : "received"}</span>
          {debt.processingFee > 0 && <span>One-time processing fee: {formatCurrency(debt.processingFee, currency)} · Expensed {formatDate(debt.originationDate)}</span>}
          <span>{hasSchedule ? `${debt.annualInterestRate}% annual · ${debt.amortizationMethod === "flat" ? "Flat rate" : "Reducing balance"} · ${debt.termMonths} monthly installments` : "Amortization schedule not set up"}</span>
          {debt.dueDate && <span>Maturity {formatDate(debt.dueDate)}</span>}
        </div>
        <div className="debt-card-footer">
          <span>{borrowedMoney ? "Interest paid" : "Interest received"}: {formatCurrency(interestTotal, currency)}</span>
          {!hasSchedule && <button type="button" className="secondary-button" onClick={() => onEdit(debt)}>Set up schedule</button>}
        </div>
        {schedule.length > 0 && (
          <details className="debt-amortization">
            <summary>Amortization schedule ({schedule.length} installments)</summary>
            <p>Projected installments include future interest. The outstanding-interest estimate subtracts recorded interest; actual interest may differ from this schedule.</p>
            <div className="debt-schedule-scroll">
              <table className="debt-schedule-table">
                <thead><tr><th>#</th><th>Due</th><th>Principal</th><th>Interest</th><th>Payment</th><th>Status</th></tr></thead>
                <tbody>
                  {schedule.map((installment) => {
                    const payment = paymentsByInstallment.get(installment.installmentNumber);
                    const paidInFull = payment
                      && Math.round(payment.principalAmount * 100) >= Math.round(installment.principalAmount * 100)
                      && Math.round(payment.interestAmount * 100) >= Math.round(installment.interestAmount * 100);
                    return (
                      <tr key={installment.installmentNumber}>
                        <td>{installment.installmentNumber}</td>
                        <td>{formatDate(installment.date)}</td>
                        <td>{formatCurrency(installment.principalAmount, currency)}</td>
                        <td>{formatCurrency(installment.interestAmount, currency)}</td>
                        <td>{formatCurrency(installment.paymentAmount, currency)}</td>
                        <td>{paidInFull
                          ? <span className="installment-paid">Paid {formatDate(payment.latestDate)}</span>
                          : outstanding === 0
                            ? <span className="installment-settled">Settled early</span>
                            : <div className="installment-status-actions">
                              {payment && <span className="installment-partial">Partial · {formatCurrency(payment.totalAmount, currency)}</span>}
                              <button type="button" className="installment-record-button" onClick={() => onRecordPayment(debt, installment)}>{payment ? "Record remaining" : "Record"}</button>
                            </div>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        )}
        {payments.length > 0 && (
          <details className="debt-payment-history">
            <summary>Payment history ({payments.length})</summary>
            <div className="debt-payment-list">
              {payments.map((payment) => (
                <div className="debt-payment-row" key={payment.id}>
                  <span>{formatDate(payment.date)}{payment.note ? ` · ${payment.note}` : ""}</span>
                  <strong>{formatCurrency(payment.principalAmount + payment.interestAmount, currency)}</strong>
                  <small>
                    Principal {formatCurrency(payment.principalAmount, currency)}
                    {payment.interestAmount > 0 && ` · Interest ${formatCurrency(payment.interestAmount, currency)}`}
                    {payment.paymentCost > 0 && ` · Transaction cost ${formatCurrency(payment.paymentCost, currency)}`}
                    {payment.paymentMethod && ` · ${payment.paymentMethod}`}
                    {payment.reference && ` · Ref ${payment.reference}`}
                  </small>
                </div>
              ))}
            </div>
          </details>
        )}
      </article>
    );
  }

  return (
    <>
      <PageHeading
        eyebrow="BORROWING & LENDING"
        title="Debts & lending"
        description="Track what you owe and what others owe you. Principal changes balances; interest is tracked as income or spending."
      >
        <button type="button" className="primary-button" onClick={onAdd}><Plus size={16} /> Add loan</button>
      </PageHeading>
      <div className="summary-grid debt-summary-grid">
        <SummaryCard title="You owe" amount={outstandingFor(borrowed)} currency={currency} icon={ArrowUpRight} tone="coral" footnote="Outstanding borrowed principal" />
        <SummaryCard title="Owed to you" amount={outstandingFor(lent)} currency={currency} icon={ArrowDownLeft} tone="green" footnote="Outstanding lent principal" />
        <SummaryCard title="Interest paid" amount={interestFor(borrowed)} currency={currency} icon={ArrowUpRight} tone="coral" footnote="Included in expenses" />
        <SummaryCard title="Interest received" amount={interestFor(lent)} currency={currency} icon={ArrowDownRight} tone="green" footnote="Included in income" />
        <SummaryCard title="Interest to pay" amount={outstandingInterestFor(borrowed)} currency={currency} icon={ArrowUpRight} tone="coral" footnote="Remaining on scheduled loans" />
        <SummaryCard title="Interest owed to you" amount={outstandingInterestFor(lent)} currency={currency} icon={ArrowDownRight} tone="green" footnote="Remaining on scheduled loans" />
      </div>
      {openDebts.length > 0 ? (
        <section className="plan-section">
          <div className="plan-section-heading"><div><h2>Open balances</h2><p>Record principal and interest separately for each payment.</p></div></div>
          <div className="debt-grid">{openDebts.map(renderDebtCard)}</div>
        </section>
      ) : (
        <section className="panel planning-empty debt-empty">
          <div className="empty-chart-icon"><ArrowLeftRight size={20} /></div>
          <strong>No open debts or loans</strong>
          <span>Add money you’ve borrowed or lent to keep its outstanding balance and payments organized.</span>
          <button type="button" className="primary-button" onClick={onAdd}><Plus size={15} /> Add loan</button>
        </section>
      )}
      {settledDebts.length > 0 && (
        <section className="plan-section">
          <div className="plan-section-heading"><div><h2>Settled</h2><p>Completed borrowing and lending records.</p></div></div>
          <div className="debt-grid">{settledDebts.map(renderDebtCard)}</div>
        </section>
      )}
    </>
  );
}

function DebtModal({ debt, currency, onClose, onSave }) {
  const [direction, setDirection] = useState(debt?.direction ?? "Borrowed");
  const builtInLoanTypes = ["Sacco", "Personal debt", "Bank loan"];
  const [isCustomLoanType, setIsCustomLoanType] = useState(Boolean(debt?.loanType && !builtInLoanTypes.includes(debt.loanType)));
  const [loanType, setLoanType] = useState(debt?.loanType ?? "Personal debt");
  const [name, setName] = useState(debt?.name ?? "");
  const [counterparty, setCounterparty] = useState(debt?.counterparty ?? "");
  const [principal, setPrincipal] = useState(debt ? String(debt.principal) : "");
  const [processingFee, setProcessingFee] = useState(debt?.processingFee ? String(debt.processingFee) : "0");
  const [originationDate, setOriginationDate] = useState(debt?.originationDate ?? toDateInput(new Date()));
  const [annualInterestRate, setAnnualInterestRate] = useState(debt?.annualInterestRate === null || debt?.annualInterestRate === undefined ? "" : String(debt.annualInterestRate));
  const [dueDate, setDueDate] = useState(debt?.dueDate ?? "");
  const [termMonths, setTermMonths] = useState(debt?.termMonths ? String(debt.termMonths) : "");
  const [amortizationMethod, setAmortizationMethod] = useState(debt?.amortizationMethod ?? "reducing");
  const [note, setNote] = useState(debt?.note ?? "");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const hasPayments = (debt?.payments ?? []).length > 0;
  const hasRecordedFee = (debt?.processingFee ?? 0) > 0;

  async function submit(event) {
    event.preventDefault();
    if (isSaving) return;
    const numericPrincipal = Number(principal);
    const numericProcessingFee = Number(processingFee);
    const numericRate = Number(annualInterestRate);
    const numericTerm = Number(termMonths);
    if (!name.trim() || !counterparty.trim()) {
      setError("Enter a name and the other person's or institution's name.");
      return;
    }
    if (!loanType.trim()) {
      setError("Enter a loan type.");
      return;
    }
    if (!Number.isFinite(numericPrincipal) || numericPrincipal <= 0) {
      setError("Enter a principal amount greater than zero.");
      return;
    }
    if (!Number.isFinite(numericProcessingFee) || numericProcessingFee < 0) {
      setError("Enter a valid processing fee or zero.");
      return;
    }
    if (annualInterestRate.trim() === "" || !Number.isFinite(numericRate) || numericRate < 0) {
      setError("Enter an annual interest rate. Use 0 for an interest-free loan.");
      return;
    }
    if (!Number.isInteger(numericTerm) || numericTerm < 1 || numericTerm > 600) {
      setError("Enter a loan term between 1 and 600 months.");
      return;
    }
    const lastRecordedInstallment = Math.max(0, ...(debt?.payments ?? []).map((payment) => payment.installmentNumber ?? 0));
    if (numericTerm < lastRecordedInstallment) {
      setError(`The term cannot be shorter than the ${lastRecordedInstallment} installments already recorded.`);
      return;
    }
    if (!dueDate) {
      setError("Choose the final installment's maturity date.");
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        id: debt?.id ?? crypto.randomUUID(),
        direction,
        loanType: loanType.trim(),
        name: name.trim(),
        counterparty: counterparty.trim(),
        principal: numericPrincipal,
        processingFee: direction === "Borrowed" ? numericProcessingFee : 0,
        originationDate,
        annualInterestRate: numericRate,
        dueDate,
        termMonths: numericTerm,
        amortizationMethod,
        note: note.trim(),
        payments: debt?.payments ?? [],
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="transaction-modal planning-modal" role="dialog" aria-modal="true" aria-labelledby="debt-modal-title">
        <div className="modal-heading">
          <div><span className="eyebrow">BORROWING & LENDING</span><h2 id="debt-modal-title">{debt ? debt.termMonths ? "Edit loan schedule" : "Set up amortization schedule" : "Add debt or loan"}</h2><p>Record the principal separately from your income and spending.</p></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>
        <form onSubmit={submit}>
          <label className="form-label">Direction
            <select value={direction} onChange={(event) => setDirection(event.target.value)} disabled={Boolean(debt)}>
              <option value="Borrowed">Borrowed — I owe the money</option>
              <option value="Lent">Lent — someone owes me</option>
            </select>
          </label>
          <label className="form-label">Loan type
            <select value={isCustomLoanType ? "__custom" : loanType} onChange={(event) => {
              const custom = event.target.value === "__custom";
              setIsCustomLoanType(custom);
              setLoanType(custom ? (builtInLoanTypes.includes(loanType) ? "" : loanType) : event.target.value);
            }}>
              <option value="Sacco">Sacco</option>
              <option value="Personal debt">Personal debt</option>
              <option value="Bank loan">Bank loan</option>
              <option value="__custom">Add a new type…</option>
            </select>
          </label>
          {isCustomLoanType && <label className="form-label">New loan type<input value={loanType} onChange={(event) => setLoanType(event.target.value)} placeholder="e.g. Microfinance" maxLength={60} required /></label>}
          <div className="form-row">
            <label className="form-label">Loan name<input autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(""); }} placeholder="e.g. Car loan" /></label>
            <label className="form-label">Other person or institution<input value={counterparty} onChange={(event) => { setCounterparty(event.target.value); setError(""); }} placeholder="e.g. Bank or person's name" /></label>
          </div>
          <div className="form-row">
            <label className="form-label">Original principal <span className="field-currency">{currency}</span>
              <div className="amount-input-wrap">
                <span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                <input type="number" min="0.01" step="0.01" value={principal} onChange={(event) => { setPrincipal(event.target.value); setError(""); }} placeholder="0.00" disabled={hasPayments} />
              </div>
            </label>
            <label className="form-label">Annual interest rate
              <div className="rate-input-wrap"><input type="number" min="0" step="0.01" value={annualInterestRate} onChange={(event) => { setAnnualInterestRate(event.target.value); setError(""); }} placeholder="0.00" /><span>%</span></div>
            </label>
          </div>
          <div className="form-row">
            <label className="form-label">Loan date<input type="date" value={originationDate} onChange={(event) => { setOriginationDate(event.target.value); setError(""); }} required disabled={hasRecordedFee} /></label>
            {direction === "Borrowed" && (
              <label className="form-label">Loan processing fee <span className="optional-label">One-time expense · {currency}</span>
                <div className="amount-input-wrap">
                  <span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                  <input type="number" min="0" step="0.01" value={processingFee} onChange={(event) => { setProcessingFee(event.target.value); setError(""); }} placeholder="0.00" disabled={hasRecordedFee} />
                </div>
              </label>
            )}
          </div>
          {hasRecordedFee && <p className="debt-form-hint">This processing fee has already been recorded as an expense and cannot be changed.</p>}
          {!hasRecordedFee && direction === "Borrowed" && <p className="debt-form-hint">The processing fee is recorded once as an expense on the loan date. It does not increase principal or accrue interest.</p>}
          <div className="form-row">
            <label className="form-label">Interest method
              <select value={amortizationMethod} onChange={(event) => setAmortizationMethod(event.target.value)}>
                <option value="flat">Flat rate</option>
                <option value="reducing">Reducing balance</option>
              </select>
            </label>
            <label className="form-label">Term <span className="optional-label">Months</span>
              <input type="number" min="1" max="600" step="1" value={termMonths} onChange={(event) => { setTermMonths(event.target.value); setError(""); }} placeholder="e.g. 24" />
            </label>
          </div>
          <label className="form-label">Maturity date <span className="optional-label">Final installment</span><input type="date" value={dueDate} onChange={(event) => { setDueDate(event.target.value); setError(""); }} required /></label>
          {hasPayments && <p className="debt-form-hint">The original principal can’t be changed because this loan has recorded payments. Updating the schedule changes future projections only.</p>}
          {!hasPayments && <p className="debt-form-hint">Monthly installments are generated backwards from the maturity date. Interest rates are annual; interest is entered manually when recording actual payments.</p>}
          <label className="form-label">Note <span className="optional-label">Optional</span><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add any useful details" /></label>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-footer">
            <span><span className="private-dot" />Saved to your account</span>
            <button type="button" className="secondary-button" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button type="submit" className="primary-button" disabled={isSaving}>{isSaving ? "Saving…" : <><Check size={15} /> {debt ? "Save schedule" : "Save record"}</>}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function DebtPaymentModal({ debt, installment, currency, onClose, onSave }) {
  const outstanding = getDebtOutstanding(debt);
  const borrowedMoney = debt.direction === "Borrowed";
  const installmentPayments = (debt.payments ?? []).filter((payment) => payment.installmentNumber === installment.installmentNumber);
  const installmentPrincipalPaid = installmentPayments.reduce((sum, payment) => sum + payment.principalAmount, 0);
  const installmentInterestPaid = installmentPayments.reduce((sum, payment) => sum + payment.interestAmount, 0);
  const defaultPrincipal = Math.min(Math.max(0, installment.principalAmount - installmentPrincipalPaid), outstanding);
  const defaultInterest = Math.max(0, installment.interestAmount - installmentInterestPaid);
  const [principalAmount, setPrincipalAmount] = useState(String(defaultPrincipal));
  const [interestAmount, setInterestAmount] = useState(String(defaultInterest));
  const [paymentCost, setPaymentCost] = useState("");
  const [date, setDate] = useState(toDateInput(new Date()));
  const [paymentMethod, setPaymentMethod] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (isSaving) return;
    const numericPrincipal = Number(principalAmount);
    const numericInterest = Number(interestAmount);
    const numericPaymentCost = paymentCost.trim() === "" ? 0 : Number(paymentCost);
    if (!Number.isFinite(numericPrincipal) || numericPrincipal < 0
      || !Number.isFinite(numericInterest) || numericInterest < 0
      || !Number.isFinite(numericPaymentCost) || numericPaymentCost < 0
      || numericPrincipal + numericInterest <= 0) {
      setError("Enter a positive principal or interest amount.");
      return;
    }
    if (numericPrincipal > outstanding) {
      setError("The principal amount cannot exceed the outstanding balance.");
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        id: crypto.randomUUID(),
        debtId: debt.id,
        installmentNumber: installment.installmentNumber,
        principalAmount: numericPrincipal,
        interestAmount: numericInterest,
        paymentCost: numericPaymentCost,
        paymentMethod: paymentMethod.trim(),
        reference: reference.trim(),
        date,
        note: note.trim(),
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="transaction-modal planning-modal" role="dialog" aria-modal="true" aria-labelledby="debt-payment-title">
        <div className="modal-heading">
          <div><span className="eyebrow">{borrowedMoney ? "PAY DOWN DEBT" : "RECORD REPAYMENT"}</span><h2 id="debt-payment-title">Record installment {installment.installmentNumber}</h2><p>{debt.name} · Due {formatDate(installment.date)} · Outstanding principal {formatCurrency(outstanding, currency)}</p></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="form-row">
            <label className="form-label">Principal {borrowedMoney ? "repaid" : "received"} <span className="field-currency">{currency}</span>
              <div className="amount-input-wrap">
                <span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                <input type="number" min="0" max={outstanding} step="0.01" value={principalAmount} onChange={(event) => { setPrincipalAmount(event.target.value); setError(""); }} />
              </div>
            </label>
            <label className="form-label">Interest {borrowedMoney ? "paid" : "received"} <span className="field-currency">{currency}</span>
              <div className="amount-input-wrap">
                <span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                <input type="number" min="0" step="0.01" value={interestAmount} onChange={(event) => { setInterestAmount(event.target.value); setError(""); }} />
              </div>
            </label>
          </div>
          {debt.loanType === "Personal debt" && borrowedMoney && (
            <label className="form-label">Transaction cost <span className="optional-label">Optional · {currency}</span>
              <div className="amount-input-wrap">
                <span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                <input type="number" min="0" step="0.01" value={paymentCost} onChange={(event) => { setPaymentCost(event.target.value); setError(""); }} placeholder="0.00" />
              </div>
            </label>
          )}
          <label className="form-label">Payment date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
          <div className="form-row">
            <PaymentMethodField value={paymentMethod} onChange={setPaymentMethod} placeholder="Choose or enter a method" />
            <label className="form-label">Transaction reference<input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Receipt or confirmation number" /></label>
          </div>
          <label className="form-label">Note <span className="optional-label">Optional</span><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note or reference" /></label>
          <p className="debt-form-hint">Principal changes the outstanding balance. Interest is added to your transactions as {borrowedMoney ? "an expense" : "income"}.</p>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-footer">
            <span><span className="private-dot" />Saved to your account</span>
            <button type="button" className="secondary-button" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button type="submit" className="primary-button" disabled={isSaving}>{isSaving ? "Saving…" : <><Check size={15} /> Record payment</>}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function GoalModal({ goal, currency, transactions, onClose, onSave }) {
  const [name, setName] = useState(goal.name ?? "");
  const [target, setTarget] = useState(goal.target ? String(goal.target) : "");
  const [recurringContribution, setRecurringContribution] = useState(goal.recurringContribution ?? false);
  const [contributionAmount, setContributionAmount] = useState(goal.contributionAmount ? String(goal.contributionAmount) : "");
  const [contributionFrequency, setContributionFrequency] = useState(goal.contributionFrequency ?? "monthly");
  const initialTransactionIds = [
    ...(goal.transactionIds ?? []),
    ...(goal.id ? transactions.filter((transaction) => transaction.goalId === goal.id).map((transaction) => transaction.id) : []),
  ];
  const [transactionIds, setTransactionIds] = useState(() => [...new Set(initialTransactionIds)]);
  const [error, setError] = useState("");

  function toggleTransaction(id) {
    setTransactionIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function submit(event) {
    event.preventDefault();
    const numericTarget = Number(target);
    if (!name.trim()) {
      setError("Enter a name for this goal.");
      return;
    }
    if (!Number.isFinite(numericTarget) || numericTarget <= 0) {
      setError("Enter a target greater than zero.");
      return;
    }
    const numericContribution = Number(contributionAmount);
    if (recurringContribution && (!Number.isFinite(numericContribution) || numericContribution <= 0)) {
      setError("Enter a recurring contribution amount greater than zero.");
      return;
    }
    onSave({
      id: goal.id ?? crypto.randomUUID(),
      name: name.trim(),
      target: numericTarget,
      transactionIds: transactionIds.filter((id) => transactions.some((transaction) => transaction.id === id)),
      recurringContribution,
      contributionAmount: recurringContribution ? numericContribution : null,
      contributionFrequency,
      archived: goal.archived ?? false,
    });
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="transaction-modal planning-modal" role="dialog" aria-modal="true" aria-labelledby="goal-modal-title">
        <div className="modal-heading">
          <div><span className="eyebrow">SAVINGS PLAN</span><h2 id="goal-modal-title">{goal.id ? "Edit goal" : "Create a goal"}</h2><p>Track progress by linking investment transactions.</p></div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>
        <form onSubmit={submit}>
          <label className="form-label">Goal name<input autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(""); }} placeholder="e.g. Emergency fund" /></label>
          <label className="form-label">Target amount <span className="field-currency">{currency}</span>
            <div className="amount-input-wrap">
              <span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
              <input type="number" min="0.01" step="0.01" value={target} onChange={(event) => { setTarget(event.target.value); setError(""); }} placeholder="0.00" />
            </div>
          </label>
          <label className="person-transfer-toggle goal-recurring-toggle">
            <input type="checkbox" checked={recurringContribution} onChange={(event) => setRecurringContribution(event.target.checked)} />
            <span>Set a recurring contribution</span>
          </label>
          {recurringContribution && (
            <div className="form-row">
              <label className="form-label">Contribution amount <span className="field-currency">{currency}</span>
                <input type="number" min="0.01" step="0.01" value={contributionAmount} onChange={(event) => { setContributionAmount(event.target.value); setError(""); }} placeholder="0.00" />
              </label>
              <label className="form-label">Contribution frequency
                <select value={contributionFrequency} onChange={(event) => setContributionFrequency(event.target.value)}>
                  <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
                </select>
              </label>
            </div>
          )}
          <div className="form-label">
            <span>Contributing transactions <span className="optional-label">Investments</span></span>
            <div className="goal-transaction-list">
              {transactions.length ? transactions.map((transaction) => (
                <label className="goal-transaction-option" key={transaction.id}>
                  <input type="checkbox" checked={transactionIds.includes(transaction.id)} onChange={() => toggleTransaction(transaction.id)} />
                  <span><strong>{transaction.name}</strong><small>{transaction.category} · {formatDate(transaction.date)}</small></span>
                  <b>{formatCurrency(transaction.amount, currency)}</b>
                </label>
              )) : <span className="goal-no-transactions">No unassigned investment transactions yet.</span>}
            </div>
          </div>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-footer">
            <span><span className="private-dot" />Saved to your account</span>
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary-button"><Check size={15} /> Save goal</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function HoldingModal({ holding, currency, categories, onClose, onSave, onAddCategory }) {
  const [name, setName] = useState(holding.name ?? "");
  const [symbol, setSymbol] = useState(holding.symbol ?? "");
  const [category, setCategory] = useState(holding.category ?? categories[0] ?? "Other");
  const [newType, setNewType] = useState("");
  const [showNewType, setShowNewType] = useState(false);
  const [typeError, setTypeError] = useState("");
  const [units, setUnits] = useState(holding.units ? String(holding.units) : "");
  const [costBasis, setCostBasis] = useState(holding.costBasis ? String(holding.costBasis) : "");
  const [currentValue, setCurrentValue] = useState(holding.currentValue !== undefined ? String(holding.currentValue) : "");
  const [error, setError] = useState("");

  async function addType() {
    const result = await onAddCategory("Investment", newType);
    if (result.error) {
      setTypeError(result.error);
      return;
    }
    setCategory(result.category);
    setNewType("");
    setTypeError("");
    setShowNewType(false);
  }

  function submit(event) {
    event.preventDefault();
    const numericUnits = Number(units);
    const numericCostBasis = Number(costBasis);
    const numericCurrentValue = Number(currentValue);
    if (!name.trim()) {
      setError("Enter an investment name.");
      return;
    }
    if (!Number.isFinite(numericUnits) || numericUnits <= 0) {
      setError("Enter units greater than zero.");
      return;
    }
    if (!Number.isFinite(numericCostBasis) || numericCostBasis <= 0) {
      setError("Enter a purchase cost greater than zero.");
      return;
    }
    if (currentValue.trim() === "" || !Number.isFinite(numericCurrentValue) || numericCurrentValue < 0) {
      setError("Enter a valid current value.");
      return;
    }
    onSave({
      id: holding.id ?? crypto.randomUUID(),
      name: name.trim(),
      symbol: symbol.trim().toUpperCase(),
      category,
      units: numericUnits,
      costBasis: numericCostBasis,
      currentValue: numericCurrentValue,
    });
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="transaction-modal planning-modal" role="dialog" aria-modal="true" aria-labelledby="holding-modal-title">
        <div className="modal-heading">
          <div><span className="eyebrow">PORTFOLIO HOLDING</span><h2 id="holding-modal-title">{holding.id ? "Edit holding" : "Add a holding"}</h2><p>Enter the purchase cost and current value; update the value as it changes.</p></div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>
        <form onSubmit={submit}>
          <label className="form-label">Investment name<input autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(""); }} placeholder="e.g. S&P 500 ETF" /></label>
          <div className="form-row">
            <label className="form-label">Symbol <span className="optional-label">Optional</span><input value={symbol} onChange={(event) => setSymbol(event.target.value)} placeholder="e.g. VOO" /></label>
            <div className="form-label">
              <span>Type</span>
              <div className="category-select-row">
                <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Holding type">{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select>
                <button type="button" className="add-category-button" onClick={() => { setShowNewType(!showNewType); setTypeError(""); }}><Plus size={14} /> New type</button>
              </div>
              {showNewType && (
                <div className="new-category-row">
                  <input
                    autoFocus
                    value={newType}
                    onChange={(event) => { setNewType(event.target.value); setTypeError(""); }}
                    onKeyDown={(event) => event.key === "Enter" && (event.preventDefault(), addType())}
                    placeholder="New investment type"
                    aria-label="New holding type"
                  />
                  <button type="button" className="primary-button" onClick={addType}>Add</button>
                </div>
              )}
              {typeError && <div className="form-error category-error">{typeError}</div>}
            </div>
          </div>
          <div className="form-row">
            <label className="form-label">Units<input type="number" min="0.000001" step="any" value={units} onChange={(event) => { setUnits(event.target.value); setError(""); }} placeholder="0" /></label>
            <label className="form-label">Purchase cost <span className="field-currency">{currency}</span>
              <div className="amount-input-wrap"><span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span><input type="number" min="0.01" step="0.01" value={costBasis} onChange={(event) => { setCostBasis(event.target.value); setError(""); }} placeholder="0.00" /></div>
            </label>
          </div>
          <label className="form-label">Current value <span className="field-currency">{currency}</span>
            <div className="amount-input-wrap"><span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span><input type="number" min="0" step="0.01" value={currentValue} onChange={(event) => { setCurrentValue(event.target.value); setError(""); }} placeholder="0.00" /></div>
          </label>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-footer">
            <span><span className="private-dot" />Saved to your account</span>
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary-button"><Check size={15} /> Save holding</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function AnalyticsPage({ currency, totals, monthlyData, expenseCategories, biggestCategory, expenseChange, personTransfers, range, setRange, customDateRange, setCustomDateRange, onAdd }) {
  const highestIncomeMonth = [...monthlyData].sort((a, b) => b.income - a.income)[0];
  const monthlySavingsRate = totals.income > 0 ? Math.max(0, ((totals.income - totals.expenses - totals.investments) / totals.income) * 100) : 0;
  return (
    <>
      <PageHeading eyebrow="THE BIGGER PICTURE" title="Analytics" description="Spending and income patterns.">
        <RangeSelect range={range} setRange={setRange} customDateRange={customDateRange} setCustomDateRange={setCustomDateRange} />
      </PageHeading>
      <section className="analytics-highlight">
        <div className="highlight-icon"><Sparkles size={19} /></div>
        <div><span className="highlight-eyebrow">A LITTLE PERSPECTIVE</span><p>{biggestCategory ? `You spent ${formatCurrency(biggestCategory.value, currency)} on ${biggestCategory.name.toLowerCase()} during this period${expenseChange !== null ? `, ${expenseChange <= 0 ? `${Math.abs(expenseChange).toFixed(0)}% less than last month` : `${expenseChange.toFixed(0)}% more than last month`}` : ""}.` : "Add some transactions to discover patterns in your spending."} {totals.income > 0 ? `Your savings rate is ${monthlySavingsRate.toFixed(0)}%.` : ""}</p></div>
      </section>
      <section className="summary-grid analytics-summary">
        <SummaryCard title="Income" amount={totals.income} currency={currency} icon={ArrowDownLeft} tone="green" footnote="Money received" />
        <SummaryCard title="Spending" amount={totals.expenses} currency={currency} icon={ArrowUpRight} tone="coral" footnote="Everyday expenses" change={expenseChange} />
        <SummaryCard title="Investments" amount={totals.investments} currency={currency} icon={BarChart3} tone="purple" footnote="Contributions made" />
        <SummaryCard title="Savings rate" amount={monthlySavingsRate} currency="USD" icon={Wallet} tone="blue" footnote={`${monthlySavingsRate.toFixed(0)}% of income`} isPercent />
      </section>
      <div className="analytics-grid">
        <section className="panel analytics-trend">
          <div className="panel-heading"><div><h2>Cash flow breakdown</h2><p>Income, spending, and investing by month</p></div></div>
          <div className="chart-legend"><span><i className="legend-dot income-dot" /> Income</span><span><i className="legend-dot expense-dot" /> Spending</span><span><i className="legend-dot investment-dot" /> Investing</span></div>
          <div className="analytics-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyData} margin={{ top: 10, right: 14, left: 0, bottom: 0 }}>
                <defs><linearGradient id="analyticsIncome" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#65a986" stopOpacity={0.16} /><stop offset="100%" stopColor="#65a986" stopOpacity={0} /></linearGradient><linearGradient id="analyticsExpenses" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ed917d" stopOpacity={0.12} /><stop offset="100%" stopColor="#ed917d" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="#edf0ed" strokeDasharray="3 4" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#59655c", fontSize: 12 }} dy={12} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "#59655c", fontSize: 12 }} tickFormatter={(value) => formatCurrency(value, currency, true)} />
                <Tooltip content={<ChartTooltip currency={currency} />} />
                <Area type="monotone" dataKey="income" name="Income" stroke="#62a783" strokeWidth={2.5} fill="url(#analyticsIncome)" activeDot={{ r: 4, strokeWidth: 0 }} />
                <Area type="monotone" dataKey="expenses" name="Spending" stroke="#e98e7b" strokeWidth={2.5} fill="url(#analyticsExpenses)" activeDot={{ r: 4, strokeWidth: 0 }} />
                <Area type="monotone" dataKey="investments" name="Investing" stroke="#9886ca" strokeWidth={2} fill="transparent" activeDot={{ r: 4, strokeWidth: 0 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="panel spending-panel">
          <div className="panel-heading"><div><h2>Spending breakdown</h2><p>Where your expenses go</p></div></div>
          {expenseCategories.length ? (
            <div className="spending-list">
              {expenseCategories.map((category) => {
                const percent = totals.expenses ? (category.value / totals.expenses) * 100 : 0;
                return <div className="spending-item" key={category.name}>
                  <div className="spending-item-top"><span><i className="legend-dot" style={{ backgroundColor: category.color }} />{category.name}</span><strong>{formatCurrency(category.value, currency)}</strong></div>
                  <div className="spending-track"><div style={{ width: `${percent}%`, backgroundColor: category.color }} /></div>
                  <span className="spending-percent">{percent.toFixed(0)}% of spending</span>
                </div>;
              })}
            </div>
          ) : <EmptyChart onAdd={onAdd} />}
        </section>
      </div>
      <section className="panel person-transfers-panel">
        <div className="panel-heading">
          <div><h2>Top 10 person-to-person transfers</h2><p>Largest sent and received transfers in this period</p></div>
        </div>
        {personTransfers.length ? (
          <div className="table-scroll">
            <table className="transaction-table">
              <thead><tr><th>BENEFICIARY</th><th>TRANSACTION</th><th>DIRECTION</th><th>DATE</th><th className="amount-heading">AMOUNT</th></tr></thead>
              <tbody>
                {personTransfers.map((transfer) => (
                  <tr key={transfer.id}>
                    <td className="transfer-person">{transfer.person}</td>
                    <td>{transfer.name}</td>
                    <td><span className={`type-badge ${transfer.type.toLowerCase()}`}>{transfer.type === "Expense" ? "Sent" : "Received"}</span></td>
                    <td className="date-cell">{formatDate(transfer.date)}</td>
                    <td className={`amount-cell ${transfer.type.toLowerCase()}`}>{formatCurrency(transfer.amount, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-transactions transfer-empty">
            <div className="empty-chart-icon"><ArrowLeftRight size={20} /></div>
            <strong>No person-to-person transfers yet</strong>
            <span>Tag an expense or income as a person-to-person transfer when adding it.</span>
            <button className="primary-button" onClick={onAdd}><Plus size={15} /> Add transfer</button>
          </div>
        )}
      </section>
      <section className="panel observations-panel">
        <div className="panel-heading"><div><h2>Worth a look</h2><p>A few helpful things your numbers reveal</p></div><Sparkles size={18} className="observation-sparkle" /></div>
        <div className="observations-grid">
          <div className="observation-card"><span className="observation-number">01</span><div><strong>Your biggest spending category</strong><p>{biggestCategory ? `${biggestCategory.name} accounts for ${totals.expenses ? ((biggestCategory.value / totals.expenses) * 100).toFixed(0) : 0}% of your spending at ${formatCurrency(biggestCategory.value, currency)}.` : "Your category breakdown will appear here once you log expenses."}</p></div></div>
          <div className="observation-card"><span className="observation-number">02</span><div><strong>Your best income month</strong><p>{highestIncomeMonth?.income ? `${highestIncomeMonth.month} has been your strongest month, with ${formatCurrency(highestIncomeMonth.income, currency)} in income.` : "Track income to see which month brings in the most."}</p></div></div>
          <div className="observation-card"><span className="observation-number">03</span><div><strong>Keep building your future</strong><p>{totals.investments ? `You've invested ${formatCurrency(totals.investments, currency)} in this period. Consistency matters more than timing.` : "Log investment contributions alongside everyday spending for a fuller picture."}</p></div></div>
        </div>
      </section>
    </>
  );
}

function TransactionTable({ transactions, currency, onEdit, compact = false }) {
  return (
    <div className="table-scroll">
      <table className="transaction-table">
        <thead><tr><th>TRANSACTION</th><th>CATEGORY</th><th>DATE</th><th>TYPE</th><th className="amount-heading">AMOUNT</th><th className="amount-heading">COST</th><th className="action-heading"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>
          {transactions.map((transaction) => {
            const Icon = categoryIcons[transaction.category] ?? (transaction.type === "Income" ? ArrowDownLeft : transaction.type === "Investment" ? BarChart3 : Wallet);
            return (
              <tr key={transaction.id}>
                <td><div className="transaction-name-cell"><span className={`transaction-icon ${transaction.type.toLowerCase()}`}><Icon size={17} strokeWidth={1.9} /></span><span className="transaction-name-text"><strong>{transaction.name}</strong>{(transaction.note || transaction.paymentMethod || transaction.reference || transaction.person) && <small>{[transaction.note, transaction.paymentMethod && `Paid via ${transaction.paymentMethod}`, transaction.reference && `Ref ${transaction.reference}`, transaction.person && `Beneficiary ${transaction.person}`].filter(Boolean).join(" · ")}</small>}</span></div></td>
                <td><span className="category-chip"><i className="legend-dot" style={{ backgroundColor: CATEGORY_COLORS[transaction.category] ?? "#9baba5" }} />{transaction.category}</span></td>
                <td className="date-cell">{formatDate(transaction.date)}</td>
                <td><span className={`type-badge ${transaction.type.toLowerCase()}`}>{transaction.type}</span></td>
                <td className={`amount-cell ${transaction.type.toLowerCase()}`}>{transaction.type === "Income" ? "+" : "−"}{formatCurrency(transaction.amount, currency)}</td>
                <td className="amount-cell">{formatCurrency(transaction.cost ?? 0, currency)}</td>
                <td className="action-cell">{transaction.debtPaymentId || transaction.debtProcessingFeeDebtId
                  ? <span className="linked-transaction-indicator" title={transaction.debtPaymentId ? "Interest from debt payment" : "Loan processing fee"} aria-label="Automatically recorded loan cost"><Check size={14} /></span>
                  : <button type="button" className="icon-button" onClick={() => onEdit(transaction)} aria-label={`Edit ${transaction.name}`} title="Edit transaction"><Pencil size={15} /></button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PayslipImportModal({ categories, debts, goals, transactions, onClose, onCreateGoal, onRead, onSave, currency }) {
  const fileInput = useRef(null);
  const [fileName, setFileName] = useState("");
  const [period, setPeriod] = useState("");
  const [reconciliationDifference, setReconciliationDifference] = useState(null);
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState("");
  const [failures, setFailures] = useState({});
  const [isReading, setIsReading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  function getLoanPaymentPreview(entry) {
    const debt = debts.find((item) => item.id === entry.debtId && item.direction === "Borrowed");
    if (!debt) return { error: "Select an existing borrowed loan, or import this deduction as an expense." };

    const allocation = allocateScheduledLoanPayment(debt, entry.date, Number(entry.amount));
    if (allocation.error) return allocation;

    return {
      ...allocation,
      payment: {
        id: entry.id,
        debtId: debt.id,
        installmentNumber: allocation.installment.installmentNumber,
        principalAmount: allocation.principalAmount,
        interestAmount: allocation.interestAmount,
        paymentCost: 0,
        paymentMethod: "Payroll deduction",
        reference: entry.note,
        date: entry.date,
        note: entry.note,
      },
    };
  }

  function isDuplicate(entry) {
    const transactionDuplicate = transactions.some((transaction) =>
      transaction.date === entry.date
      && transaction.type === entry.type
      && transaction.name.trim().toLowerCase() === entry.name.trim().toLowerCase()
      && Number(transaction.amount) === Number(entry.amount),
    );
    if (transactionDuplicate) return true;
    const debt = debts.find((item) => item.id === entry.debtId);
    const installment = debt ? getInstallmentForDate(debt, entry.date) : null;
    return Boolean(installment && debt.payments?.some((payment) =>
      payment.installmentNumber === installment.installmentNumber
      && payment.date?.slice(0, 7) === entry.date.slice(0, 7),
    ));
  }

  async function selectFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setFailures({});
    setIsReading(true);
    try {
      const result = await onRead(file);
      setFileName(result.fileName);
      setPeriod(`${result.period.label} payslip · assigned to ${result.usagePeriod.label}`);
      setReconciliationDifference(result.reconciliationDifference);
      setEntries(result.entries.map((entry) => ({
        ...entry,
        id: crypto.randomUUID(),
        selected: !isDuplicate(entry),
      })));
    } catch (readError) {
      setEntries([]);
      setError(readError.message || String(readError));
    } finally {
      setIsReading(false);
    }
  }

  function updateEntry(id, updates) {
    setEntries((current) => current.map((entry) => entry.id === id ? { ...entry, ...updates } : entry));
    setFailures((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  async function importEntries(event) {
    event.preventDefault();
    const selectedEntries = entries.filter((entry) => entry.selected);
    if (!selectedEntries.length) {
      setError("Select at least one entry to import.");
      return;
    }
    if (selectedEntries.some((entry) =>
      !entry.name.trim()
      || !entry.date
      || !Number.isFinite(Number(entry.amount))
      || Number(entry.amount) <= 0
      || !categories[entry.type]?.includes(entry.category),
    )) {
      setError("Check that each selected entry has a name, date, valid amount, and category.");
      return;
    }
    const invalidLoanPayment = selectedEntries.find((entry) => entry.debtId && getLoanPaymentPreview(entry).error);
    if (invalidLoanPayment) {
      setError(getLoanPaymentPreview(invalidLoanPayment).error);
      return;
    }

    setError("");
    setIsSaving(true);
    try {
      const transactionsToSave = selectedEntries.map((entry) => {
        const transaction = { ...entry };
        delete transaction.selected;
        return {
          ...transaction,
          name: entry.name.trim(),
          amount: Number(entry.amount),
          cost: 0,
          isPersonTransfer: false,
          person: "",
          goalId: entry.goalId ?? "",
          debtPaymentId: "",
          recurringExpenseId: "",
          paymentMethod: "",
          reference: "",
          debtPayment: entry.debtId ? getLoanPaymentPreview(entry).payment : null,
        };
      });
      const result = await onSave(transactionsToSave);
      const savedIds = new Set(result.savedIds);
      setEntries((current) => current.filter((entry) => !savedIds.has(entry.id)));
      setFailures(Object.fromEntries(result.failures.map((failure) => [failure.id, failure.message])));
      if (result.failures.length) setError("Some entries could not be saved. Correct the issue and retry.");
    } catch (saveError) {
      setError(`Could not import the selected entries: ${saveError.message || String(saveError)}`);
    } finally {
      setIsSaving(false);
    }
  }

  const selectedCount = entries.filter((entry) => entry.selected).length;
  const hasReconciliationMismatch = reconciliationDifference !== null && Math.abs(reconciliationDifference) > 0.01;

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !isSaving && onClose()}>
      <section className="transaction-modal payslip-modal" role="dialog" aria-modal="true" aria-labelledby="payslip-modal-title">
        <div className="modal-heading">
          <div><span className="eyebrow">TRANSACTION IMPORT</span><h2 id="payslip-modal-title">Import a payslip</h2><p>Pay and deductions are assigned to the month after the payslip period.</p></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog" disabled={isSaving}><X size={19} /></button>
        </div>
        <form onSubmit={importEntries}>
          <input ref={fileInput} className="sr-only" type="file" accept=".pdf,application/pdf" onChange={selectFile} aria-label="Choose a payslip PDF" />
          <div className="payslip-file-row">
            <div><strong>{fileName || "Choose a PDF payslip"}</strong><span>Text extraction happens in this browser; your PDF is not uploaded.</span></div>
            <button type="button" className="secondary-button" onClick={() => fileInput.current?.click()} disabled={isReading || isSaving}>
              <FileText size={15} /> {isReading ? "Reading…" : fileName ? "Choose another" : "Choose PDF"}
            </button>
          </div>
          {isReading && <div className="payslip-message" role="status">Reading payslip locally…</div>}
          {error && <div className="form-error payslip-error" role="alert">{error}</div>}
          {entries.length > 0 && (
            <>
              <div className={`payslip-reconciliation ${hasReconciliationMismatch ? "warning" : ""}`}>
                <strong>{period} · {entries.length} extracted entries</strong>
                <span>{hasReconciliationMismatch
                  ? `Gross pay less listed deductions differs from net pay by ${formatCurrency(Math.abs(reconciliationDifference), currency)}. Review the entries carefully.`
                  : "Gross pay less listed deductions matches net pay."}</span>
              </div>
              <div className="payslip-entries" aria-label="Extracted payslip entries">
                {entries.map((entry) => {
                  const duplicate = isDuplicate(entry);
                  const entryError = failures[entry.id];
                  const loanPaymentPreview = entry.debtId ? getLoanPaymentPreview(entry) : null;
                  const isMappedLoan = entry.debtPaymentCandidate && entry.type === "Expense" && entry.debtId;
                  return (
                    <fieldset className="payslip-entry" key={entry.id}>
                      <legend className="sr-only">{entry.name}</legend>
                      <div className="payslip-entry-heading">
                        <label className="payslip-entry-select">
                          <input type="checkbox" checked={entry.selected} onChange={(event) => updateEntry(entry.id, { selected: event.target.checked })} />
                          <span>{isMappedLoan ? "Loan payment" : entry.debtPaymentCandidate ? "Loan deduction" : entry.type} {duplicate && <small>Possible duplicate</small>}</span>
                        </label>
                        <span>{formatCurrency(Number(entry.amount) || 0, currency)}</span>
                      </div>
                      <div className="payslip-entry-fields">
                        <label className="form-label">Name<input value={entry.name} onChange={(event) => updateEntry(entry.id, { name: event.target.value })} /></label>
                        {isMappedLoan ? (
                          <div className="form-label"><span>Type</span><strong>Loan payment</strong></div>
                        ) : (
                          <label className="form-label">Type<select value={entry.type} onChange={(event) => {
                            const type = event.target.value;
                            updateEntry(entry.id, {
                              type,
                              category: categories[type][0],
                              goalId: type === "Investment" ? entry.goalId ?? "" : "",
                              debtId: type === "Expense" ? entry.debtId ?? "" : "",
                            });
                          }}>{["Income", "Expense", "Investment"].map((type) => <option key={type}>{type}</option>)}</select></label>
                        )}
                        {!isMappedLoan && <label className="form-label">Category<select value={entry.category} onChange={(event) => updateEntry(entry.id, { category: event.target.value })}>{categories[entry.type].map((category) => <option key={category}>{category}</option>)}</select></label>}
                        {entry.type === "Investment" && (
                          <div className="form-label">
                            <span>Count toward a goal or regular saving (optional)</span>
                            <select aria-label="Count toward a goal or regular saving (optional)" value={entry.goalId ?? ""} onChange={(event) => updateEntry(entry.id, { goalId: event.target.value })}>
                              <option value="">No goal (regular savings)</option>
                              {goals.some((goal) => !goal.archived && !goal.isRegularSavings) && (
                                <optgroup label="Goals">
                                  {goals.filter((goal) => !goal.archived && !goal.isRegularSavings).map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}
                                </optgroup>
                              )}
                              {goals.some((goal) => goal.isRegularSavings) && (
                                <optgroup label="Regular savings">
                                  {goals.filter((goal) => goal.isRegularSavings).map((saving) => <option key={saving.id} value={saving.id}>{saving.name}</option>)}
                                </optgroup>
                              )}
                            </select>
                            {!goals.some((goal) => !goal.archived && !goal.isRegularSavings) && (
                              <div className="goal-link-prompt">
                                <span>No goal needed for a regular saving, such as NSSF.</span>
                                <button type="button" className="add-category-button" onClick={onCreateGoal}>Create a goal</button>
                              </div>
                            )}
                          </div>
                        )}
                        {entry.debtPaymentCandidate && entry.type === "Expense" && (
                          <label className="form-label">Match existing loan
                            <select aria-label="Match existing loan" value={entry.debtId ?? ""} onChange={(event) => {
                              const debtId = event.target.value;
                              const candidate = { ...entry, debtId };
                              updateEntry(entry.id, { debtId, selected: debtId && isDuplicate(candidate) ? false : entry.selected });
                            }}>
                              <option value="">Import as regular expense</option>
                              {debts.filter((debt) => debt.direction === "Borrowed").map((debt) => (
                                <option key={debt.id} value={debt.id}>{debt.name} · {debt.counterparty}</option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label className="form-label">Amount<input type="number" min="0.01" step="0.01" value={entry.amount} onChange={(event) => updateEntry(entry.id, { amount: event.target.value })} /></label>
                        <label className="form-label">Date<input type="date" value={entry.date} onChange={(event) => updateEntry(entry.id, { date: event.target.value })} required /></label>
                      </div>
                      {entry.debtPaymentCandidate && entry.type === "Expense" && entry.debtId && (
                        <div className={`payslip-loan-preview ${loanPaymentPreview?.error || Math.abs(loanPaymentPreview?.scheduledDifference ?? 0) > 0.01 ? "warning" : ""}`}>
                          {loanPaymentPreview?.error
                            ? loanPaymentPreview.error
                            : `Installment ${loanPaymentPreview.installment.installmentNumber}: ${formatCurrency(loanPaymentPreview.interestAmount, currency)} interest + ${formatCurrency(loanPaymentPreview.principalAmount, currency)} principal. ${Math.abs(loanPaymentPreview.scheduledDifference) > 0.01 ? `Payslip amount differs from scheduled payment by ${formatCurrency(Math.abs(loanPaymentPreview.scheduledDifference), currency)}; scheduled interest is applied first.` : "Matches the scheduled payment."}`}
                        </div>
                      )}
                      {entryError && <div className="form-error payslip-entry-error" role="alert">{entryError}</div>}
                    </fieldset>
                  );
                })}
              </div>
            </>
          )}
          <div className="modal-footer">
            <span><span className="private-dot" />Processed on this device</span>
            <button type="button" className="secondary-button" onClick={onClose} disabled={isSaving}>Cancel</button>
            {entries.length > 0 && <button type="submit" className="primary-button" disabled={isSaving || selectedCount === 0}>{isSaving ? "Importing…" : `Import ${selectedCount} ${selectedCount === 1 ? "entry" : "entries"}`}</button>}
          </div>
        </form>
      </section>
    </div>
  );
}

function TransactionModal({ transaction, initialValues = {}, beneficiaries = [], savedBeneficiaries = [], onSaveBeneficiary, onClose, onSave, onAddCategory, onCreateGoal, categories, goals, currency }) {
  const initialType = transaction?.type ?? initialValues.type ?? "Expense";
  const amountCostEditable = !transaction || canEditTransactionAmounts(transaction);
  const [type, setType] = useState(initialType);
  const [name, setName] = useState(transaction?.name ?? initialValues.name ?? "");
  const [amount, setAmount] = useState(transaction ? String(transaction.amount) : initialValues.amount ?? "");
  const [cost, setCost] = useState(transaction?.cost ? String(transaction.cost) : "");
  const [category, setCategory] = useState(transaction?.category ?? initialValues.category ?? categories[initialType][0]);
  const [date, setDate] = useState(transaction?.date ?? toDateInput(new Date()));
  const [note, setNote] = useState(transaction?.note ?? "");
  const [error, setError] = useState("");
  const [isPersonTransfer, setIsPersonTransfer] = useState(transaction?.isPersonTransfer ?? false);
  const [person, setPerson] = useState(transaction?.person ?? "");
  const [beneficiaryError, setBeneficiaryError] = useState("");
  const [isSavingBeneficiary, setIsSavingBeneficiary] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState(transaction?.paymentMethod ?? "");
  const [reference, setReference] = useState(transaction?.reference ?? "");
  const [goalId, setGoalId] = useState(transaction?.goalId ?? initialValues.goalId ?? "");
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  function changeType(nextType) {
    setType(nextType);
    setCategory(categories[nextType][0]);
    if (nextType !== "Investment") setGoalId("");
    setShowNewCategory(false);
    setNewCategory("");
    setCategoryError("");
  }

  async function saveCategory() {
    const result = await onAddCategory(type, newCategory);
    if (result.error) {
      setCategoryError(result.error);
      return;
    }
    setCategory(result.category);
    setNewCategory("");
    setShowNewCategory(false);
    setCategoryError("");
  }

  async function saveBeneficiary() {
    if (!person.trim()) return;
    setIsSavingBeneficiary(true);
    setBeneficiaryError("");
    try {
      await onSaveBeneficiary(person.trim());
    } catch (saveError) {
      setBeneficiaryError(`Could not save beneficiary: ${saveError.message || String(saveError)}`);
    } finally {
      setIsSavingBeneficiary(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (isSaving) return;
    const numericAmount = Number(amount);
    const numericCost = cost.trim() === "" ? 0 : Number(cost);
    if (!name.trim()) {
      setError("Give this transaction a name.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (!Number.isFinite(numericCost) || numericCost < 0) {
      setError("Enter a valid transaction cost.");
      return;
    }
    if (isPersonTransfer && !person.trim()) {
      setError("Enter the other person's name.");
      return;
    }
    setIsSaving(true);
    try {
      await onSave({
        id: transaction?.id ?? crypto.randomUUID(),
        name: name.trim(),
        amount: numericAmount,
        cost: numericCost,
        type,
        category,
        date,
        note: note.trim(),
        isPersonTransfer: type !== "Investment" && isPersonTransfer,
        person: isPersonTransfer && type !== "Investment" ? person.trim() : "",
        goalId: type === "Investment" ? goalId : "",
        paymentMethod: paymentMethod.trim(),
        reference: reference.trim(),
        recurringExpenseId: transaction?.recurringExpenseId ?? "",
        createdAt: transaction?.createdAt,
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="transaction-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-heading"><div><span className="eyebrow">KEEP YOUR LEDGER FRESH</span><h2 id="modal-title">{transaction ? "Edit transaction" : "Add a transaction"}</h2><p>A little detail now makes better insights later.</p></div><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div>
        <form onSubmit={submit}>
          <div className="form-label">
            <span>Transaction type</span>
            <div className="type-tabs" role="tablist" aria-label="Transaction type">
              {["Expense", "Income", "Investment"].map((item) => <button key={item} type="button" className={`type-tab ${item.toLowerCase()} ${type === item ? "selected" : ""}`} onClick={() => changeType(item)} role="tab" aria-selected={type === item}>{item}</button>)}
            </div>
          </div>
          <label className="form-label">Name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder={type === "Expense" ? "e.g. Weekly groceries" : type === "Income" ? "e.g. Monthly salary" : "e.g. NSSF or index fund contribution"} /></label>
          <div className="form-row form-row-three">
            <label className="form-label">Amount <span className="field-currency">{currency}</span><div className="amount-input-wrap"><span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span><input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" disabled={!amountCostEditable} /></div></label>
            <label className="form-label">Transaction cost <span className="optional-label">Optional</span><div className="amount-input-wrap"><span>{new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value}</span><input type="number" min="0" step="0.01" value={cost} onChange={(event) => setCost(event.target.value)} placeholder="0.00" disabled={!amountCostEditable} /></div></label>
            <label className="form-label">Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
          </div>
          {transaction && !amountCostEditable && <p className="transaction-edit-restriction" role="note">Amount and transaction cost can only be changed during the first 24 hours after creation.</p>}
          <div className="form-label">
            <span>Category</span>
            <div className="category-select-row">
              <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category">{categories[type].map((item) => <option key={item}>{item}</option>)}</select>
              <button type="button" className="add-category-button" onClick={() => { setShowNewCategory(!showNewCategory); setCategoryError(""); }}><Plus size={14} /> New category</button>
            </div>
            {showNewCategory && <div className="new-category-row"><input autoFocus value={newCategory} onChange={(event) => { setNewCategory(event.target.value); setCategoryError(""); }} onKeyDown={(event) => event.key === "Enter" && (event.preventDefault(), saveCategory())} placeholder={`New ${type.toLowerCase()} category`} aria-label="New category name" /><button type="button" className="primary-button" onClick={saveCategory}>Add</button></div>}
            {categoryError && <div className="form-error category-error">{categoryError}</div>}
          </div>
          {type !== "Investment" && (
            <div className="form-label transfer-fields">
              <label className="person-transfer-toggle"><input type="checkbox" checked={isPersonTransfer} onChange={(event) => { setIsPersonTransfer(event.target.checked); setError(""); }} /><span>Person-to-person transfer</span></label>
              {isPersonTransfer && (
                <div className="person-field">
                  <label htmlFor="transaction-beneficiary">Beneficiary</label>
                  <div className="beneficiary-input-row">
                    <input id="transaction-beneficiary" list="transaction-beneficiaries" value={person} onChange={(event) => { setPerson(event.target.value); setBeneficiaryError(""); setError(""); }} placeholder="Who was this sent to or received from?" />
                    <datalist id="transaction-beneficiaries">{beneficiaries.map((beneficiary) => <option key={beneficiary} value={beneficiary} />)}</datalist>
                    <button
                      type="button"
                      className="secondary-button beneficiary-save-button"
                      onClick={saveBeneficiary}
                      disabled={!person.trim() || isSavingBeneficiary || savedBeneficiaries.some((beneficiary) => beneficiary.toLowerCase() === person.trim().toLowerCase())}
                    >
                      {isSavingBeneficiary ? "Saving…" : savedBeneficiaries.some((beneficiary) => beneficiary.toLowerCase() === person.trim().toLowerCase()) ? "Saved" : "Save beneficiary"}
                    </button>
                  </div>
                  {beneficiaryError && <div className="form-error category-error" role="alert">{beneficiaryError}</div>}
                </div>
              )}
            </div>
          )}
          {type === "Investment" && (
            <div className="form-label">
              <span>Count toward a goal or regular saving (optional)</span>
              <select aria-label="Count toward a goal or regular saving (optional)" value={goalId} onChange={(event) => setGoalId(event.target.value)}>
                <option value="">No goal (regular savings)</option>
                {goals.some((goal) => !goal.archived && !goal.isRegularSavings) && (
                  <optgroup label="Goals">
                    {goals.filter((goal) => !goal.archived && !goal.isRegularSavings).map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}
                  </optgroup>
                )}
                {goals.some((goal) => goal.isRegularSavings) && (
                  <optgroup label="Regular savings">
                    {goals.filter((goal) => goal.isRegularSavings).map((saving) => <option key={saving.id} value={saving.id}>{saving.name}</option>)}
                  </optgroup>
                )}
              </select>
              {!goals.some((goal) => !goal.archived && !goal.isRegularSavings) && (
                <div className="goal-link-prompt">
                  <span>No goal needed for a regular saving, such as NSSF.</span>
                  <button type="button" className="add-category-button" onClick={onCreateGoal}>Create a goal</button>
                </div>
              )}
            </div>
          )}
          <div className="form-row">
            <PaymentMethodField value={paymentMethod} onChange={setPaymentMethod} optional placeholder="Choose or enter a method" />
            <label className="form-label">Transaction reference <span className="optional-label">Optional</span><input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Receipt or confirmation number" /></label>
          </div>
          <label className="form-label">Note <span className="optional-label">Optional</span><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note or merchant" /></label>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-footer"><span><span className="private-dot" />Saved to your account</span><button type="button" className="secondary-button" onClick={onClose} disabled={isSaving}>Cancel</button><button type="submit" className="primary-button" disabled={isSaving}>{isSaving ? "Saving…" : transaction ? <><Check size={16} /> Save changes</> : <><Plus size={16} /> Save transaction</>}</button></div>
        </form>
      </section>
    </div>
  );
}

function AppNotice({ title, message, action, loading = false, error = false }) {
  return (
    <main className="auth-page">
      <section className={`auth-card app-notice-card ${error ? "error" : ""}`} aria-live={error ? "assertive" : "polite"} role={error ? "alert" : undefined}>
        <img src="/icon.svg" alt="" className="auth-logo" />
        {loading ? (
          <div className="ledger-loading-indicator" role="status">
            <span className="sr-only">{title}</span>
            <span className="ledger-loading-dot" aria-hidden="true" />
            <span className="ledger-loading-dot" aria-hidden="true" />
            <span className="ledger-loading-dot" aria-hidden="true" />
          </div>
        ) : (
          <>
            {error && <div className="app-notice-error-icon" aria-hidden="true"><AlertTriangle size={22} /></div>}
            {error && <span className="app-notice-kicker">LEDGER STATUS</span>}
            <h1>{title}</h1>
            <p>{message}</p>
          </>
        )}
        {action && <div className="auth-actions">{action}</div>}
      </section>
    </main>
  );
}

function AuthScreen({ configured = true, initialError = "" }) {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (mode === "signup" && password !== confirmPassword) {
      setError("Passwords do not match.");
      setNotice("");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!supabase) throw new Error("Supabase is not configured.");
      const result = mode === "signup"
        ? await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin },
        })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (mode === "signup" && !result.data.session) {
        setNotice("Check your email to confirm your account, then sign in.");
      } else if (mode === "signup") {
        setNotice("Account created. Loading your ledger…");
      }
    } catch (submitError) {
      setError(submitError.message || "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!supabase) throw new Error("Supabase is not configured.");
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (oauthError) throw oauthError;
    } catch (oauthError) {
      setError(oauthError.message || "Google sign-in failed.");
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <img src="/icon.svg" alt="" className="auth-logo" />
          <span>Ledgerly - Personal Finance</span>
        </div>
        {!configured ? (
          <>
            <div className="auth-intro">
              <span className="auth-kicker">SETUP</span>
              <h1>Connect Supabase</h1>
            </div>
            <p>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, or the public <code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code> / <code>SUPABASE_PUBLISHABLE_KEY</code>, in your environment.</p>
            <p className="auth-note">Run the SQL in <code>supabase/schema.sql</code> in your Supabase project first. Existing browser data will not be imported.</p>
          </>
        ) : (
          <>
            <div className="auth-intro">
              {mode === "signup" && <span className="auth-kicker">A FRESH START</span>}
              <h1>{mode === "signup" ? "Your money, in focus." : "Welcome back."}</h1>
              <p>{mode === "signup" ? "Create an account to start your ledger." : "Sign in to pick up where you left off."}</p>
            </div>
            <button type="button" className="google-auth-button" onClick={signInWithGoogle} disabled={busy}>
              <GoogleMark />
              <span>{busy ? "Connecting…" : "Continue with Google"}</span>
            </button>
            <div className="auth-divider"><span>or use email</span></div>
            <form className="auth-form" onSubmit={submit}>
              <label className="form-label auth-field">Email
                <input type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
              </label>
              <label className="form-label auth-field">Password
                <input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? 8 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} required />
              </label>
              {mode === "signup" && (
                <label className="form-label auth-field">Confirm password
                  <input type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
                </label>
              )}
              {error && <p className="auth-error" role="alert">{error}</p>}
              {notice && <p className="auth-notice" role="status">{notice}</p>}
              <button className="primary-button auth-submit" type="submit" disabled={busy}>
                {busy ? "Please wait…" : <><span>{mode === "signup" ? "Create account" : "Sign in"}</span><ArrowUpRight size={17} /></>}
              </button>
            </form>
            <div className="auth-switch">
              <span>{mode === "signup" ? "Already have an account?" : "New to Ledgerly?"}</span>
              <button type="button" className="auth-mode-toggle" onClick={() => { setMode((current) => current === "signin" ? "signup" : "signin"); setError(""); setNotice(""); }}>
                {mode === "signup" ? "Sign in" : "Create account"}
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.31v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.09Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.99 7.28-2.66l-3.57-2.77c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88l3.69-2.84Z" />
      <path fill="#EA4335" d="M12 4.37c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37Z" />
    </svg>
  );
}

export default App;
