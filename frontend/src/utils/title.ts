import type { DashboardData } from "../types";
import { formatCurrency } from "./format.ts";

const APP_NAME = "Trading Dashboard";

/** True when the exchange's numbers can be trusted (live auth or mock data). */
export function isAvailable(data: DashboardData, exchange: "Zerodha" | "Delta"): boolean {
  const auth = data.auth_statuses.find((a) => a.exchange === exchange);
  return auth?.status === "Authenticated" || auth?.status === "Mock";
}

/**
 * Browser tab title built only from exchanges that are actually connected, e.g.
 *   "+₹1,250.00 · +$459.04 | NIFTY 24,512 · Trading Dashboard"
 *   "+$459.04 · Trading Dashboard"            (Zerodha token expired)
 *   "⚠ No exchange connected · Trading Dashboard"
 */
export function buildTabTitle(data: DashboardData): string {
  const pnlParts: string[] = [];
  if (isAvailable(data, "Zerodha")) {
    pnlParts.push(formatCurrency(data.zerodha_pnl.unrealized, "INR", true));
  }
  if (isAvailable(data, "Delta")) {
    pnlParts.push(formatCurrency(data.delta_pnl.unrealized, "USD", true));
  }
  if (pnlParts.length === 0) return `⚠ No exchange connected · ${APP_NAME}`;

  const niftyPart = data.nifty
    ? ` | NIFTY ${data.nifty.ltp.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`
    : "";
  return `${pnlParts.join(" · ")}${niftyPart} · ${APP_NAME}`;
}
