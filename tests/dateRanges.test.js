import assert from "node:assert/strict";
import test from "node:test";
import {
  formatDate,
  formatDateRangeLabel,
  getDateRangeBounds,
  getDefaultDateRange,
  isDateWithinRange,
} from "../src/lib/dateRanges.js";

test("defaults the custom range to the past 30 calendar days", () => {
  const today = new Date(2026, 11, 7);

  assert.deepEqual(getDefaultDateRange(today), {
    start: "2026-11-08",
    end: "2026-12-07",
  });
  assert.deepEqual(getDateRangeBounds("30 days", {}, today), {
    start: "2026-11-08",
    end: "2026-12-07",
  });
});

test("includes both endpoints of a custom date range", () => {
  const bounds = getDateRangeBounds("Custom", {
    start: "2026-11-01",
    end: "2026-11-30",
  });

  assert.equal(isDateWithinRange("2026-11-01", bounds), true);
  assert.equal(isDateWithinRange("2026-11-30", bounds), true);
  assert.equal(isDateWithinRange("2026-10-31", bounds), false);
  assert.equal(isDateWithinRange("2026-12-01", bounds), false);
});

test("formats dates as day/month/two-digit year", () => {
  assert.equal(formatDate("2026-12-07"), "07/12/26");
  assert.equal(formatDate("2026-01-03"), "03/01/26");
});

test("describes the selected date range with exact boundaries", () => {
  assert.equal(formatDateRangeLabel({ start: "2026-11-08", end: "2026-12-07" }), "from 08/11/26 to 07/12/26");
  assert.equal(formatDateRangeLabel({ start: null, end: null }), "across all dates");
});
