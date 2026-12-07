import test from "node:test";
import assert from "node:assert/strict";
import { isNetworkFailure } from "../src/lib/offlineLedger.js";

test("recognizes connection failures that should be queued for retry", () => {
  assert.equal(isNetworkFailure(new TypeError("Failed to fetch")), true);
  assert.equal(isNetworkFailure(Object.assign(new Error("Service unavailable"), { status: 503 })), true);
  assert.equal(isNetworkFailure(Object.assign(new Error("Request failed"), { status: 0 })), true);
});

test("does not queue application and validation errors as offline work", () => {
  assert.equal(isNetworkFailure(Object.assign(new Error("Invalid payment amount"), { status: 400 })), false);
  assert.equal(isNetworkFailure(Object.assign(new Error("Duplicate category"), { code: "23505" })), false);
});
