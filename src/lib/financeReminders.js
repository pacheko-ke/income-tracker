import { createAmortizationSchedule } from "./amortization.js";

function getDebtSchedule(debt) {
  const hasSchedule = Number.isInteger(debt.termMonths)
    && debt.termMonths > 0
    && Number.isFinite(debt.annualInterestRate)
    && debt.annualInterestRate >= 0
    && typeof debt.dueDate === "string"
    && /^\d{4}-\d{2}-\d{2}$/.test(debt.dueDate)
    && ["flat", "reducing"].includes(debt.amortizationMethod)
    && Number.isFinite(debt.principal)
    && debt.principal > 0;
  if (!hasSchedule) return null;

  return createAmortizationSchedule({
    principal: debt.principal,
    annualInterestRate: debt.annualInterestRate,
    termMonths: debt.termMonths,
    maturityDate: debt.dueDate,
    method: debt.amortizationMethod,
  });
}

export function getInstallmentForDate(debt, date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const schedule = getDebtSchedule(debt);
  if (!schedule) return null;

  const installment = schedule.find((item) => item.date.slice(0, 7) === date.slice(0, 7));
  if (!installment) return null;

  const installmentPayments = (debt.payments ?? []).filter((payment) => payment.installmentNumber === installment.installmentNumber);
  const paidPrincipalCents = installmentPayments.reduce((sum, payment) => sum + Math.round(payment.principalAmount * 100), 0);
  const paidInterestCents = installmentPayments.reduce((sum, payment) => sum + Math.round(payment.interestAmount * 100), 0);
  const totalPaidPrincipalCents = (debt.payments ?? []).reduce((sum, payment) => sum + Math.round(payment.principalAmount * 100), 0);
  const outstandingPrincipalCents = Math.max(0, Math.round(debt.principal * 100) - totalPaidPrincipalCents);
  const principalCents = Math.min(
    Math.max(0, Math.round(installment.principalAmount * 100) - paidPrincipalCents),
    outstandingPrincipalCents,
  );
  const interestCents = Math.max(0, Math.round(installment.interestAmount * 100) - paidInterestCents);

  return {
    ...installment,
    principalAmount: principalCents / 100,
    interestAmount: interestCents / 100,
    paymentAmount: (principalCents + interestCents) / 100,
  };
}

export function allocateScheduledLoanPayment(debt, date, amount) {
  const installment = getInstallmentForDate(debt, date);
  if (!installment) return { error: `No scheduled installment for ${date.slice(0, 7)}.` };
  if (installment.paymentAmount <= 0) return { error: "This month's loan installment has already been fully recorded." };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Enter a loan deduction amount greater than zero." };

  const amountCents = Math.round(amount * 100);
  const interestCents = Math.min(amountCents, Math.round(installment.interestAmount * 100));
  const principalCents = amountCents - interestCents;
  const outstandingCents = Math.max(
    0,
    Math.round(debt.principal * 100)
      - (debt.payments ?? []).reduce((sum, payment) => sum + Math.round(payment.principalAmount * 100), 0),
  );
  if (principalCents > outstandingCents) {
    return { error: "This deduction is greater than the loan's remaining principal and scheduled interest." };
  }

  return {
    installment,
    interestAmount: interestCents / 100,
    principalAmount: principalCents / 100,
    scheduledDifference: (amountCents - Math.round(installment.paymentAmount * 100)) / 100,
  };
}

export function getNextUnpaidInstallment(debt) {
  const schedule = getDebtSchedule(debt);
  if (!schedule) return null;

  const paymentsByInstallment = new Map();
  (debt.payments ?? [])
    .filter((payment) => Number.isInteger(payment.installmentNumber))
    .forEach((payment) => {
      const current = paymentsByInstallment.get(payment.installmentNumber) ?? { principalAmount: 0, interestAmount: 0 };
      current.principalAmount += payment.principalAmount;
      current.interestAmount += payment.interestAmount;
      paymentsByInstallment.set(payment.installmentNumber, current);
    });

  return schedule.find((installment) => {
    const payment = paymentsByInstallment.get(installment.installmentNumber);
    return !payment
      || Math.round(payment.principalAmount * 100) < Math.round(installment.principalAmount * 100)
      || Math.round(payment.interestAmount * 100) < Math.round(installment.interestAmount * 100);
  }) ?? null;
}
