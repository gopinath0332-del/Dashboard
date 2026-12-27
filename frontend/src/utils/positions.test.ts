import { test } from "node:test";
import assert from "node:assert/strict";
import type { PositionItem } from "../types";
import { holdingLabel, nearerExit, partialDistancePct, pickTopMovers, stopDistanceLabel, stopDistancePct } from "./positions.ts";

const pos = (symbol: string, total_pnl: number, pnl_pct: number) =>
  ({ symbol, total_pnl, pnl_pct }) as PositionItem;

test("mixed book picks best gainer and worst loser", () => {
  const { gainer, loser } = pickTopMovers([pos("A", 50, 5), pos("B", -20, -8), pos("C", 99, 12), pos("D", -5, -1)]);
  assert.equal(gainer?.symbol, "C");
  assert.equal(loser?.symbol, "B");
});

test("all in profit: no loser (screenshot case: WLDUSD +$13.74 was shown as Top Loser)", () => {
  const { gainer, loser } = pickTopMovers([pos("RIVERUSD", 99.68, 40), pos("WLDUSD", 13.74, 6.1)]);
  assert.equal(gainer?.symbol, "RIVERUSD");
  assert.equal(loser, null);
});

test("all in loss: no gainer", () => {
  const { gainer, loser } = pickTopMovers([pos("A", -10, -2), pos("B", -30, -9)]);
  assert.equal(gainer, null);
  assert.equal(loser?.symbol, "B");
});

test("flat and empty books have neither", () => {
  assert.deepEqual(pickTopMovers([pos("A", 0, 0)]), { gainer: null, loser: null });
  assert.deepEqual(pickTopMovers([]), { gainer: null, loser: null });
});

test("stop distance is measured against the position's side", () => {
  const at = (side: string, stop_loss_price: number | null) =>
    stopDistancePct({ side, ltp: 100, stop_loss_price } as PositionItem);
  assert.equal(at("LONG", 95), 5);
  assert.equal(at("SHORT", 105), 5);
  assert.equal(at("LONG", 102), -2); // already crossed
  assert.equal(at("LONG", null), null);
});

test("partial exit distance is measured in the position's favour", () => {
  const at = (side: string, partial_exit_price: number | null, partial_exit_done = false) =>
    partialDistancePct({ side, ltp: 100, partial_exit_price, partial_exit_done } as PositionItem);
  assert.equal(at("LONG", 105), 5);
  assert.equal(at("SHORT", 95), 5);
  assert.equal(at("LONG", 99), -1); // already reached
  assert.equal(at("LONG", 105, true), null);
  assert.equal(at("LONG", null), null);
});

test("nearerExit compares stop and partial exit", () => {
  const at = (side: string, stop_loss_price: number | null, partial_exit_price: number | null) =>
    nearerExit({ side, ltp: 100, stop_loss_price, partial_exit_price } as PositionItem);
  assert.equal(at("LONG", 96, 103), "partial");
  assert.equal(at("SHORT", 102, 90), "stop");
  assert.equal(at("LONG", 95, 105), "stop"); // tie
  assert.equal(at("LONG", 101, 105), "stop"); // stop crossed, waiting for candle close
  assert.equal(at("LONG", 95, null), null);
  assert.equal(at("LONG", null, 105), null);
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

test("stopDistanceLabel says a crossed trailing stop still waits for the candle close", () => {
  const label = (side: string, stop_loss_trailing: boolean, distPct: number) =>
    stopDistanceLabel({ side, stop_loss_trailing } as PositionItem, distPct);
  assert.equal(label("LONG", true, 2.46), "TSL 2.5%");
  assert.equal(label("SHORT", false, 2.7), "SL 2.7%");
  assert.equal(label("LONG", true, 0), "Below TSL, awaiting close");
  assert.equal(label("SHORT", true, -1), "Above TSL, awaiting close");
  assert.equal(label("LONG", false, -1), "SL crossed");
});
