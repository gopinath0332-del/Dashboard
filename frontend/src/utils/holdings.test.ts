import { test } from "node:test";
import assert from "node:assert/strict";
import type { HoldingItem } from "../types";
import { groupBySector, sumHoldings } from "./holdings.ts";

const h = (symbol: string, sector: string, invested_value: number, current_value: number, day_pnl: number) =>
  ({ symbol, sector, invested_value, current_value, day_pnl, overall_pnl: current_value - invested_value }) as HoldingItem;

test("sectors are ordered by value, stocks A-Z, with subtotals", () => {
  const groups = groupBySector([h("Z", "IT", 100, 110, 10), h("B", "Bank", 400, 300, 0), h("A", "IT", 100, 100, -20)]);
  assert.deepEqual(groups.map((g) => [g.sector, g.items.map((i) => i.symbol)]), [["Bank", ["B"]], ["IT", ["A", "Z"]]]);
  assert.deepEqual(groups[1].totals, {
    invested: 200, current: 210, dayPnl: -10, pnl: 10, dayPct: (-10 / 220) * 100, pnlPct: 5,
  });
});

test("nothing invested gives 0%, not NaN", () => {
  assert.equal(sumHoldings([]).pnlPct, 0);
  assert.equal(sumHoldings([]).dayPct, 0);
});
