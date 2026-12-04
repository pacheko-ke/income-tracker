import { createAmortizationSchedule } from "./amortization.js";

export function getNextUnpaidInstallment(debt) {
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

  const schedule = createAmortizationSchedule({
    principal: debt.principal,
    annualInterestRate: debt.annualInterestRate,
    termMonths: debt.termMonths,
    maturityDate: debt.dueDate,
    method: debt.amortizationMethod,
  });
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
