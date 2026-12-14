import { test } from "node:test";
import assert from "node:assert/strict";
import type { AuthState, DashboardData } from "../types";
import { buildTabTitle } from "./title.ts";

function makeData(zerodha: AuthState, delta: AuthState, nifty?: number): DashboardData {
  return {
    auth_statuses: [
      { exchange: "Zerodha", status: zerodha, detail: "" },
      { exchange: "Delta", status: delta, detail: "" },
    ],
    zerodha_pnl: { unrealized: 125000 },
    delta_pnl: { unrealized: 459.04 },
    nifty: nifty === undefined ? null : { ltp: nifty },
  } as unknown as DashboardData;
}

test("both exchanges authenticated shows both PnLs and NIFTY", () => {
  assert.equal(
    buildTabTitle(makeData("Authenticated", "Authenticated", 24512.4)),
    "+₹1,25,000.00 · +$459.04 | NIFTY 24,512 · Trading Dashboard",
  );
});

test("Zerodha token expired shows only Delta PnL (not ₹0.00)", () => {
  assert.equal(
    buildTabTitle(makeData("Token Expired", "Authenticated")),
    "+$459.04 · Trading Dashboard",
  );
});

test("Delta down shows only Zerodha PnL", () => {
  assert.equal(
    buildTabTitle(makeData("Authenticated", "Unreachable")),
    "+₹1,25,000.00 · Trading Dashboard",
  );
});

test("mock mode counts as available", () => {
  assert.equal(buildTabTitle(makeData("Mock", "Mock")), "+₹1,25,000.00 · +$459.04 · Trading Dashboard");
});

test("nothing connected says so instead of ₹0.00", () => {
  assert.equal(
    buildTabTitle(makeData("Missing Token", "Auth Error")),
    "⚠ No exchange connected · Trading Dashboard",
  );
});
