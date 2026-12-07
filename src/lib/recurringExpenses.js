export function addRecurrenceDate(value, frequency) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)
    || !Number.isFinite(date.getTime())
    || date.toISOString().slice(0, 10) !== value) {
    throw new Error("A valid due date is required.");
  }
  if (frequency === "weekly") {
    date.setUTCDate(date.getUTCDate() + 7);
  } else if (frequency === "yearly") {
    const day = date.getUTCDate();
    const wasMonthEnd = day === new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(1);
    date.setUTCFullYear(date.getUTCFullYear() + 1);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(wasMonthEnd ? lastDay : Math.min(day, lastDay));
  } else if (frequency === "monthly") {
    const day = date.getUTCDate();
    const wasMonthEnd = day === new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + 1);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(wasMonthEnd ? lastDay : Math.min(day, lastDay));
  } else {
    throw new Error("Frequency must be weekly, monthly, or yearly.");
  }
  return date.toISOString().slice(0, 10);
}

export function splitRecurringAmount(amount, periodAmount, startDate, frequency) {
  const amountCents = Math.round(amount * 100);
  const periodCents = Math.round(periodAmount * 100);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0
    || !Number.isSafeInteger(periodCents) || periodCents <= 0) {
    throw new Error("Payment and recurring amounts must be valid positive currency amounts.");
  }

  const allocations = [];
  let remainingCents = amountCents;
  let date = startDate;
  while (remainingCents > 0) {
    const allocationCents = Math.min(remainingCents, periodCents);
    allocations.push({ amount: allocationCents / 100, date });
    remainingCents -= allocationCents;
    if (remainingCents > 0) date = addRecurrenceDate(date, frequency);
  }
  return allocations;
}

export function allocateCostAcrossPayments(cost, payments) {
  const costCents = Math.round((cost ?? 0) * 100);
  const paymentCents = payments.map((payment) => Math.round(payment.amount * 100));
  const totalPaymentCents = paymentCents.reduce((sum, amount) => sum + amount, 0);
  if (!Number.isSafeInteger(costCents) || costCents < 0
    || !payments.length || paymentCents.some((amount) => !Number.isSafeInteger(amount) || amount <= 0)
    || !Number.isSafeInteger(totalPaymentCents)) {
    throw new Error("Transaction cost and payment amounts must be valid currency amounts.");
  }

  const costShares = paymentCents.map((amount, index) => {
    const exactCents = costCents * amount / totalPaymentCents;
    return { index, cents: Math.floor(exactCents), fraction: exactCents % 1 };
  });
  let remainingCents = costCents - costShares.reduce((sum, share) => sum + share.cents, 0);
  costShares
    .slice()
    .sort((left, right) => right.fraction - left.fraction)
    .slice(0, remainingCents)
    .forEach((share) => {
      costShares[share.index].cents += 1;
      remainingCents -= 1;
    });

  return payments.map((payment, index) => ({
    ...payment,
    cost: costShares[index].cents / 100,
  }));
}
