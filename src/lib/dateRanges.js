function toLocalDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getDefaultDateRange(today = new Date()) {
  const end = new Date(today);
  const start = new Date(today);
  start.setDate(start.getDate() - 29);
  return { start: toLocalDateInput(start), end: toLocalDateInput(end) };
}

export function getDateRangeBounds(range, customDateRange, today = new Date()) {
  if (range === "Custom") {
    return {
      start: customDateRange.start || null,
      end: customDateRange.end || null,
    };
  }

  const start = new Date(today);
  const end = toLocalDateInput(today);
  if (range === "30 days") start.setDate(start.getDate() - 29);
  else if (range === "90 days") start.setDate(start.getDate() - 90);
  else if (range === "This year") start.setMonth(0, 1);
  else return { start: null, end: null };
  return { start: toLocalDateInput(start), end };
}

export function isDateWithinRange(date, bounds) {
  return (!bounds.start || date >= bounds.start) && (!bounds.end || date <= bounds.end);
}

export function formatDate(value) {
  const date = new Date(`${value}T12:00:00`);
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear()).slice(-2);
  return `${day}/${month}/${year}`;
}

export function formatDateRangeLabel(bounds) {
  if (bounds.start && bounds.end) return `from ${formatDate(bounds.start)} to ${formatDate(bounds.end)}`;
  if (bounds.start) return `from ${formatDate(bounds.start)} onward`;
  if (bounds.end) return `through ${formatDate(bounds.end)}`;
  return "across all dates";
}
