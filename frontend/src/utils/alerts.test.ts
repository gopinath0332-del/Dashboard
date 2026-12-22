import { test } from "node:test";
import assert from "node:assert/strict";
import type { DashboardData, PositionItem } from "../types";
import { buildAlerts, stopNeedsAttention } from "./alerts.ts";

const data = (over: object) =>
  ({
    auth_statuses: [{ exchange: "Zerodha", status: "Authenticated", detail: "Connected" }],
    bot_health: [{ name: "Zerodha-MCX", service: "mcx", status: "Running" }],
    orders: [],
    ...over,
  }) as unknown as DashboardData;

test("nothing wrong gives no alerts; an unknown bot status is not an alarm", () => {
  assert.deepEqual(buildAlerts(data({})), []);
  assert.deepEqual(buildAlerts(data({ bot_health: [{ name: "A", service: "a", status: "Unknown" }] })), []);
});

test("expired login, stopped bot and rejections, latest rejection first", () => {
  const order = (symbol: string, timestamp: string) => ({
    symbol, timestamp, exchange: "Zerodha", is_rejected: true, status_message: "No funds",
  });
  const texts = buildAlerts(
    data({
      auth_statuses: [{ exchange: "Zerodha", status: "Token Expired", detail: "" }],
      bot_health: [{ name: "Zerodha-MCX", service: "mcx", status: "Stopped" }],
      orders: [order("TCS", "2026-12-22 09:20:00"), order("INFY", "2026-12-22 10:20:00")],
    })
  ).map((a) => a.text);
  assert.deepEqual(texts, [
    "Zerodha is not connected: Token Expired",
    "Zerodha-MCX bot is stopped",
    "INFY order rejected: No funds (and 1 more)",
  ]);
});

test("stop-loss attention: missing or near on Delta only", () => {
  const pos = (exchange: string, stop_loss_price: number | null) =>
    ({ exchange, side: "LONG", ltp: 100, stop_loss_price }) as PositionItem;
  assert.equal(stopNeedsAttention(pos("Delta", null)), true);
  assert.equal(stopNeedsAttention(pos("Delta", 97)), true);
  assert.equal(stopNeedsAttention(pos("Delta", 90)), false);
  assert.equal(stopNeedsAttention(pos("Zerodha", null)), false);
});
