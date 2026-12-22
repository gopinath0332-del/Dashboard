import type { DashboardData, PositionItem } from "../types";
import { stopDistancePct } from "./positions.ts";
import { readableSymbol } from "./symbol.ts";
import { isAvailable } from "./title.ts";

export interface Alert {
  id: string;
  text: string;
  opensOrders?: boolean;
}

/** Below this distance (% of price) a stop-loss is close enough to point out. */
export const STOP_NEAR_PCT = 5;

/** A Delta position with no stop-loss, or one that is close or crossed. Zerodha reports no stops. */
export function stopNeedsAttention(pos: PositionItem): boolean {
  if (pos.exchange !== "Delta") return false;
  const distance = stopDistancePct(pos);
  return distance === null || distance < STOP_NEAR_PCT;
}

/** Things to show at the top of every tab, most serious first. */
export function buildAlerts(data: DashboardData): Alert[] {
  const alerts: Alert[] = [];
  for (const auth of data.auth_statuses) {
    if (!isAvailable(data, auth.exchange)) {
      alerts.push({
        id: `auth-${auth.exchange}`,
        text: `${auth.exchange} is not connected: ${auth.status}${auth.detail ? ` (${auth.detail})` : ""}`,
      });
    }
  }
  for (const bot of data.bot_health) {
    if (bot.status === "Stopped") alerts.push({ id: `bot-${bot.service}`, text: `${bot.name} bot is stopped` });
  }
  const rejected = data.orders
    .filter((o) => o.is_rejected)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  if (rejected.length > 0) {
    const latest = rejected[0];
    const { name } = readableSymbol(latest.symbol, latest.exchange);
    const more = rejected.length > 1 ? ` (and ${rejected.length - 1} more)` : "";
    alerts.push({
      id: "rejected",
      text: `${name} order rejected${latest.status_message ? `: ${latest.status_message}` : ""}${more}`,
      opensOrders: true,
    });
  }
  return alerts;
}
