import { test } from "node:test";
import assert from "node:assert/strict";
import type { PositionItem } from "../types";
import { holdingLabel, openPnlPct, stopDistancePct } from "./positions.ts";

test("open PnL % ignores what a Zerodha position already booked", () => {
  const base = { quantity: -2, entry_price: 1000, unrealized_pnl: 100, total_pnl: 500, pnl_pct: 25 };
  assert.equal(openPnlPct({ ...base, exchange: "Zerodha", notional_value: 400 } as PositionItem), 25);
  assert.equal(openPnlPct({ ...base, exchange: "Zerodha" } as PositionItem), 5);
  assert.equal(openPnlPct({ ...base, exchange: "Delta" } as PositionItem), 25);
});

test("stop distance is measured against the position's side", () => {
  const at = (side: string, stop_loss_price: number | null) =>
    stopDistancePct({ side, ltp: 100, stop_loss_price } as PositionItem);
  assert.equal(at("LONG", 95), 5);
  assert.equal(at("SHORT", 105), 5);
  assert.equal(at("LONG", 102), -2); // already crossed
  assert.equal(at("LONG", null), null);
});

test("holding label", () => {
  const held = (holding_days: number | null, holding_days_at_least = false) =>
    holdingLabel({ holding_days, holding_days_at_least } as PositionItem);
  assert.equal(held(0), "Today");
  assert.equal(held(1), "1 day");
  assert.equal(held(12), "12 days");
  assert.equal(held(1, true), "1+ days");
  assert.equal(held(null), null);
});
