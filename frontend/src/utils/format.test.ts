// Run with: npm test  (Node's built-in test runner; no extra deps)
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatCompactCurrency, formatCurrency } from "./format.ts";

test("INR uses Indian lakh/crore grouping", () => {
  assert.equal(formatCurrency(999, "INR"), "₹999.00");
  assert.equal(formatCurrency(12345, "INR"), "₹12,345.00");
  assert.equal(formatCurrency(100000, "INR"), "₹1,00,000.00");
  assert.equal(formatCurrency(2398494, "INR"), "₹23,98,494.00");
  assert.equal(formatCurrency(12345678.9, "INR"), "₹1,23,45,678.90");
});

test("sign goes before the rupee symbol", () => {
  assert.equal(formatCurrency(-52302, "INR"), "-₹52,302.00");
  assert.equal(formatCurrency(1250, "INR", true), "+₹1,250.00");
  assert.equal(formatCurrency(0, "INR", true), "₹0.00");
});

test("USD keeps US grouping", () => {
  assert.equal(formatCurrency(1234567.5, "USD"), "$1,234,567.50");
  assert.equal(formatCurrency(-0.0123, "USD", false, true), "-$0.0123");
});

test("compact INR uses k / L / Cr", () => {
  assert.equal(formatCompactCurrency(850, "INR"), "+₹850");
  assert.equal(formatCompactCurrency(-4500, "INR"), "-₹4.5k");
  assert.equal(formatCompactCurrency(250000, "INR"), "+₹2.5L");
  assert.equal(formatCompactCurrency(15000000, "INR"), "+₹1.5Cr");
});

test("compact USD uses k / M, never L", () => {
  assert.equal(formatCompactCurrency(250000, "USD"), "+$250.0k");
  assert.equal(formatCompactCurrency(-2500000, "USD"), "-$2.5M");
});
