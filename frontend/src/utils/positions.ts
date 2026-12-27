import type { PositionItem } from "../types";

/**
 * Best and worst position by PnL %.
 * A position only counts as a gainer if it is in profit, and as a loser if it is in loss,
 * so the "Top Loser" card never shows a profitable position (and vice versa).
 */
export function pickTopMovers(positions: PositionItem[]): {
  gainer: PositionItem | null;
  loser: PositionItem | null;
} {
  let gainer: PositionItem | null = null;
  let loser: PositionItem | null = null;
  for (const p of positions) {
    if (p.total_pnl > 0 && (!gainer || p.pnl_pct > gainer.pnl_pct)) gainer = p;
    if (p.total_pnl < 0 && (!loser || p.pnl_pct < loser.pnl_pct)) loser = p;
  }
  return { gainer, loser };
}

/**
 * How far (% of LTP) price must move against the position to hit its stop-loss.
 * Zero or negative means the stop level is already crossed; null means no stop-loss.
 */
export function stopDistancePct(pos: PositionItem): number | null {
  if (!pos.stop_loss_price || pos.ltp <= 0) return null;
  const gap = pos.side === "LONG" ? pos.ltp - pos.stop_loss_price : pos.stop_loss_price - pos.ltp;
  return (gap / pos.ltp) * 100;
}

/** How far (% of LTP) price must move in the position's favour to reach its partial exit; null when none is pending. */
export function partialDistancePct(pos: PositionItem): number | null {
  if (!pos.partial_exit_price || pos.partial_exit_done || pos.ltp <= 0) return null;
  const gap = pos.side === "LONG" ? pos.partial_exit_price - pos.ltp : pos.ltp - pos.partial_exit_price;
  return (gap / pos.ltp) * 100;
}

/** Which exit price is closer to; null unless both are pending. A tie goes to the stop, the one that costs money. */
export function nearerExit(pos: PositionItem): "stop" | "partial" | null {
  const stop = stopDistancePct(pos);
  const partial = partialDistancePct(pos);
  if (stop === null || partial === null) return null;
  return partial < stop ? "partial" : "stop";
}

/** The bot checks its trailing stop only at candle close, so a live price past it is not an exit yet. */
export function stopDistanceLabel(pos: PositionItem, distPct: number): string {
  if (distPct > 0) return `${pos.stop_loss_trailing ? "TSL" : "SL"} ${distPct.toFixed(1)}%`;
  if (!pos.stop_loss_trailing) return "SL crossed";
  return `${pos.side === "LONG" ? "Below" : "Above"} TSL, awaiting close`;
}

/** "Today", "1 day", "12 days"; a "+" means at least that long. Null when the entry date is unknown. */
export function holdingLabel(pos: PositionItem): string | null {
  if (pos.holding_days == null) return null;
  if (pos.holding_days === 0) return "Today";
  const plus = pos.holding_days_at_least ? "+" : "";
  return `${pos.holding_days}${plus} ${pos.holding_days === 1 && !plus ? "day" : "days"}`;
}
