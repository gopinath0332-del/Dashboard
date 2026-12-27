import type { HoldingItem } from "../types";

export function sumHoldings(holdings: HoldingItem[]) {
  const sum = (pick: (h: HoldingItem) => number) => holdings.reduce((acc, h) => acc + pick(h), 0);
  const invested = sum((h) => h.invested_value);
  const current = sum((h) => h.current_value);
  const dayPnl = sum((h) => h.day_pnl);
  const pnl = sum((h) => h.overall_pnl);
  const prevValue = current - dayPnl;
  return {
    invested,
    current,
    dayPnl,
    pnl,
    dayPct: prevValue > 0 ? (dayPnl / prevValue) * 100 : 0,
    pnlPct: invested > 0 ? (pnl / invested) * 100 : 0,
  };
}

/** Largest sector first, stocks A-Z inside it. */
export function groupBySector(holdings: HoldingItem[]) {
  const map = new Map<string, HoldingItem[]>();
  for (const h of holdings) map.set(h.sector, [...(map.get(h.sector) ?? []), h]);
  return [...map]
    .map(([sector, items]) => ({
      sector,
      items: items.sort((a, b) => a.symbol.localeCompare(b.symbol)),
      totals: sumHoldings(items),
    }))
    .sort((a, b) => b.totals.current - a.totals.current);
}
