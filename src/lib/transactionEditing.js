export const TRANSACTION_AMOUNT_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

export function canEditTransactionAmounts(transaction, now = Date.now()) {
  const createdAt = Date.parse(transaction?.createdAt ?? "");
  return Number.isFinite(createdAt)
    && now >= createdAt
    && now - createdAt < TRANSACTION_AMOUNT_EDIT_WINDOW_MS;
}

export function hasTransactionAmountChanges(existing, updated) {
  return existing.amount !== updated.amount
    || (existing.cost ?? 0) !== (updated.cost ?? 0);
}
