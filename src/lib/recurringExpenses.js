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
