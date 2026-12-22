import type { PositionItem } from "../types";

/** Money put into a position: the margin or value the backend reports, else quantity x entry price. */
export function investedAmount(pos: PositionItem): number {
  return pos.notional_value && pos.notional_value > 0
    ? pos.notional_value
    : Math.abs(pos.quantity) * pos.entry_price;
}

/**
 * Return on the open PnL. Zerodha's pnl_pct also counts PnL already booked on the position,
 * so it would not match the open amount shown next to it. Delta's is already open-only.
 */
export function openPnlPct(pos: PositionItem): number {
  if (pos.exchange === "Delta") return pos.pnl_pct;
  const invested = investedAmount(pos);
  return invested > 0 ? (pos.unrealized_pnl / invested) * 100 : 0;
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

/** "Today", "1 day", "12 days"; a "+" means at least that long. Null when the entry date is unknown. */
export function holdingLabel(pos: PositionItem): string | null {
  if (pos.holding_days == null) return null;
  if (pos.holding_days === 0) return "Today";
  const plus = pos.holding_days_at_least ? "+" : "";
  return `${pos.holding_days}${plus} ${pos.holding_days === 1 && !plus ? "day" : "days"}`;
}
