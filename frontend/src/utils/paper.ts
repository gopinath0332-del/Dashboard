import type { PaperTradeItem } from "../types";

/** Totals of the closed trades; open and missed ones have no result. */
export function summarizePaper(trades: PaperTradeItem[]) {
  const results = trades.flatMap((t) => (t.status === "CLOSED" && t.net_pnl != null ? [t.net_pnl] : []));
  return {
    net: results.reduce((sum, pnl) => sum + pnl, 0),
    closed: results.length,
    wins: results.filter((pnl) => pnl > 0).length,
  };
}
