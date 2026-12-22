import { test } from "node:test";
import assert from "node:assert/strict";
import { readableSymbol } from "./symbol.ts";

test("Zerodha futures and options", () => {
  assert.deepEqual(readableSymbol("GOLDM26DECFUT", "Zerodha"), { name: "GOLDM", expiry: "Dec" });
  assert.deepEqual(readableSymbol("NIFTY26DEC24500CE", "Zerodha"), { name: "NIFTY 24500 CE", expiry: "Dec" });
  assert.deepEqual(readableSymbol("NIFTY26D2424500CE", "Zerodha"), { name: "NIFTY 24500 CE", expiry: "24 Dec" });
  assert.deepEqual(readableSymbol("M&M27JAN3000.5PE", "Zerodha"), { name: "M&M 3000.5 PE", expiry: "Jan" });
});

test("stocks stay as they are, Delta drops the quote currency", () => {
  assert.deepEqual(readableSymbol("RELIANCE", "Zerodha"), { name: "RELIANCE", expiry: "" });
  assert.deepEqual(readableSymbol("BTCUSD", "Delta"), { name: "BTC", expiry: "" });
  assert.deepEqual(readableSymbol("ETHUSDT", "Delta"), { name: "ETH", expiry: "" });
});
