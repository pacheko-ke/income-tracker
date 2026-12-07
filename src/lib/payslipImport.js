const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

const MONEY_PATTERN = /^\s*(?:KSh\.?\s*)?(-?[\d,]+(?:\.\d{1,2})?)\s*$/i;

function getPayslipPeriod(text) {
  const monthPattern = MONTHS.join("|");
  const match = text.match(new RegExp(`\\b(${monthPattern})\\s+(20\\d{2})\\b`, "i"));
  if (!match) throw new Error("Could not find a month and year on this payslip.");

  const monthIndex = MONTHS.indexOf(match[1].toLowerCase());
  const year = Number(match[2]);
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const usageMonth = new Date(year, monthIndex + 1, 1);
  const usageMonthIndex = usageMonth.getMonth();
  const usageYear = usageMonth.getFullYear();
  const usageLastDay = new Date(usageYear, usageMonthIndex + 1, 0).getDate();
  return {
    label: `${match[1][0].toUpperCase()}${match[1].slice(1).toLowerCase()} ${year}`,
    date: `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
    usagePeriod: {
      label: `${MONTHS[usageMonthIndex][0].toUpperCase()}${MONTHS[usageMonthIndex].slice(1)} ${usageYear}`,
      date: `${usageYear}-${String(usageMonthIndex + 1).padStart(2, "0")}-${String(usageLastDay).padStart(2, "0")}`,
    },
  };
}

function getDeductionClassification(label) {
  if (/\b(nssf|pension|provident|retirement|shares?|savings?|investment|mutual fund)\b/i.test(label)) {
    const category = /\b(nssf|pension|provident|retirement)\b/i.test(label)
      ? "Retirement"
      : /\b(savings?|fund)\b/i.test(label)
        ? "Funds"
        : "Stocks";
    return { type: "Investment", category };
  }
  const debtPaymentCandidate = /\b(?:loan|debt|advance|mortgage|helb)\b/i.test(label);
  return {
    type: "Expense",
    category: /(paye|tax|levy|shif|nhif)/i.test(label) ? "Fees & charges" : "Other",
    debtPaymentCandidate,
  };
}

function getDeductionName(label) {
  return label.replace(/\s*\([^)]*\b(?:bal|balance)\b[^)]*\)\s*$/i, "").trim();
}

export function extractPayslipEntries(rows, text) {
  const grossIndex = rows.findIndex((row) => /\b(?:gross\s+(?:pay|salary|earnings)|total\s+earnings)\b/i.test(row.label));
  const deductionsIndex = rows.findIndex((row, index) =>
    index > grossIndex && /\btotal\s+deductions?\b/i.test(row.label),
  );
  const netIndex = rows.findIndex((row, index) =>
    index > deductionsIndex && /\b(?:net\s+(?:pay|salary)|take[\s-]*home\s+pay)\b/i.test(row.label),
  );

  if (grossIndex < 0 || deductionsIndex < 0 || netIndex < 0) {
    throw new Error("Could not identify gross pay, total deductions, and net pay on this PDF.");
  }

  const grossAmount = rows[grossIndex].amount;
  const netAmount = rows[netIndex].amount;
  if (!Number.isFinite(grossAmount) || grossAmount <= 0 || !Number.isFinite(netAmount) || netAmount < 0) {
    throw new Error("The payslip's gross pay or net pay amount could not be read.");
  }

  const period = getPayslipPeriod(text);
  const usagePeriod = period.usagePeriod;
  const note = `Imported from ${period.label} payslip · assigned to ${usagePeriod.label}`;
  const entries = [{
    name: `Salary · ${usagePeriod.label}`,
    category: "Salary",
    type: "Income",
    amount: grossAmount,
    date: usagePeriod.date,
    note,
  }];
  const deductions = rows.slice(grossIndex + 1, deductionsIndex)
    .filter((row) => row.label && Number.isFinite(row.amount) && row.amount > 0);

  deductions.forEach((deduction) => {
    const classification = getDeductionClassification(deduction.label);
    entries.push({
      name: `${getDeductionName(deduction.label)} · ${usagePeriod.label}`,
      ...classification,
      amount: deduction.amount,
      date: usagePeriod.date,
      note,
    });
  });

  if (entries.length === 1) throw new Error("No itemized payroll deductions were found on this payslip.");

  const deductionTotal = deductions.reduce((total, deduction) => total + deduction.amount, 0);
  return {
    entries,
    period,
    usagePeriod,
    reconciliationDifference: Math.round((grossAmount - deductionTotal - netAmount) * 100) / 100,
  };
}

export function getPayslipPdfRows(items) {
  const rows = [];
  const positionedItems = items
    .map((item) => ({
      text: item.str?.trim(),
      x: item.transform?.[4],
      y: item.transform?.[5],
    }))
    .filter((item) => item.text && Number.isFinite(item.x) && Number.isFinite(item.y))
    .sort((a, b) => b.y - a.y);

  positionedItems.forEach((item) => {
    let row = rows[rows.length - 1];
    if (!row || Math.abs(row.y - item.y) >= 2) {
      row = { y: item.y, items: [] };
      rows.push(row);
    }
    row.items.push(item);
  });

  return rows.map((row) => {
      const sortedItems = row.items.sort((a, b) => a.x - b.x);
      const amounts = sortedItems
        .map((item) => ({ ...item, match: item.text.match(MONEY_PATTERN) }))
        .filter((item) => item.match);
      const amountItem = amounts[amounts.length - 1];
      return {
        label: sortedItems
          .filter((item) => item !== amountItem && !MONEY_PATTERN.test(item.text))
          .map((item) => item.text)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim(),
        amount: amountItem ? Number(amountItem.match[1].replaceAll(",", "")) : null,
      };
    });
}
