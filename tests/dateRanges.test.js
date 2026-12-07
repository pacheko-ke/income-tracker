import assert from "node:assert/strict";
import test from "node:test";
import { getDateRangeBounds, getDefaultDateRange, isDateWithinRange } from "../src/lib/dateRanges.js";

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
