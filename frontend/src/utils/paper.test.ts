import assert from "node:assert/strict";
import { test } from "node:test";
import type { PaperTradeItem } from "../types.ts";
import { summarizePaper } from "./paper.ts";

const trade = (status: PaperTradeItem["status"], net_pnl: number | null): PaperTradeItem => ({
  id: "1", date: "2026-12-29", kind: "OPTION", contract: "", lots: 1, note: "", status, net_pnl,
});

test("open and missed paper trades do not count", () => {
  const trades = [trade("CLOSED", 1500), trade("CLOSED", -900), trade("OPEN", null), trade("MISSED", null)];
  assert.deepEqual(summarizePaper(trades), { net: 600, closed: 2, wins: 1 });
});
