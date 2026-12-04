function roundToCents(value) {
  return Math.round(value * 100);
}

function installmentDateFromMaturity(maturityDate, monthOffset) {
  const [year, month, day] = maturityDate.split("-").map(Number);
  const monthIndex = year * 12 + month - 1 + monthOffset;
  const targetYear = Math.floor(monthIndex / 12);
  const targetMonthIndex = ((monthIndex % 12) + 12) % 12;
  const lastDay = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
  const targetDay = Math.min(day, lastDay);
  return `${targetYear}-${String(targetMonthIndex + 1).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
}

export function createAmortizationSchedule({ principal, annualInterestRate, termMonths, maturityDate, method }) {
  if (!Number.isFinite(principal) || principal <= 0
    || !Number.isFinite(annualInterestRate) || annualInterestRate < 0
    || !Number.isInteger(termMonths) || termMonths < 1
    || !/^\d{4}-\d{2}-\d{2}$/.test(maturityDate)
    || !["flat", "reducing"].includes(method)) {
    throw new Error("Loan details are not valid for an amortization schedule.");
  }

  const principalCents = roundToCents(principal);
  const monthlyRate = annualInterestRate / 1200;
  const flatInterestCents = roundToCents(principal * monthlyRate);
  const scheduledPaymentCents = monthlyRate === 0
    ? Math.round(principalCents / termMonths)
    : Math.round((principalCents * monthlyRate / (1 - ((1 + monthlyRate) ** -termMonths))));
  let balanceCents = principalCents;

  return Array.from({ length: termMonths }, (_, index) => {
    const installmentNumber = index + 1;
    const interestCents = method === "flat"
      ? flatInterestCents
      : Math.round(balanceCents * monthlyRate);
    const principalPaymentCents = installmentNumber === termMonths
      ? balanceCents
      : Math.min(
        balanceCents,
        method === "flat"
          ? Math.round(principalCents / termMonths)
          : Math.max(0, scheduledPaymentCents - interestCents),
      );
    balanceCents = Math.max(0, balanceCents - principalPaymentCents);

    return {
      installmentNumber,
      date: installmentDateFromMaturity(maturityDate, installmentNumber - termMonths),
      principalAmount: principalPaymentCents / 100,
      interestAmount: interestCents / 100,
      paymentAmount: (principalPaymentCents + interestCents) / 100,
      balanceAfter: balanceCents / 100,
    };
  });
}
