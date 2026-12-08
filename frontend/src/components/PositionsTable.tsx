import { useMemo, useState } from "react";
import { Flame, LayoutGrid, Table2, TrendingDown, TrendingUp } from "lucide-react";
import type { OrderItem, PositionItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";

interface Props {
  positions: PositionItem[];
  orders?: OrderItem[];
}

function heatTileClass(pnlPct: number): string {
  if (pnlPct >= 5) return "border-emerald-500/50 bg-emerald-950/70";
  if (pnlPct > 0) return "border-emerald-500/30 bg-emerald-950/35";
  if (pnlPct <= -5) return "border-rose-500/50 bg-rose-950/70";
  if (pnlPct < 0) return "border-rose-500/30 bg-rose-950/35";
  return "border-slate-800 bg-slate-950/60";
}

function PositionCard({ pos }: { pos: PositionItem }) {
  const isProfit = pos.total_pnl >= 0;
  const invested =
    pos.notional_value && pos.notional_value > 0
      ? pos.notional_value
      : Math.abs(pos.quantity) * pos.entry_price;

  // Compute liquidation distance % for crypto futures when available
  let liqDistPct: number | null = null;
  if (pos.liquidation_price && pos.ltp > 0) {
    liqDistPct = Math.abs((pos.ltp - pos.liquidation_price) / pos.ltp) * 100;
  }

  return (
    <div
      className={`rounded-xl border border-slate-800 border-l-4 bg-slate-950/70 p-3.5 transition hover:border-slate-700 ${
        isProfit ? "border-l-emerald-500" : "border-l-rose-500"
      }`}
    >
      {/* Top row: Symbol + Side */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-white">{pos.symbol}</div>
          <div className="text-[11px] text-slate-400">
            {pos.segment}
            {pos.leverage ? ` · ${pos.leverage}x` : ""}
            {pos.product ? ` · ${pos.product}` : ""}
          </div>
        </div>
        <span
          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
            pos.side === "LONG"
              ? "bg-emerald-500/15 text-emerald-300"
              : "bg-rose-500/15 text-rose-300"
          }`}
        >
          {pos.side}
        </span>
      </div>

      {/* Center: Big PnL */}
      <div className="my-3 flex items-baseline justify-between gap-2">
        <div className={`text-2xl font-bold tracking-tight ${pnlColorClass(pos.total_pnl)}`}>
          {formatCurrency(pos.total_pnl, pos.currency, true)}
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            isProfit ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"
          }`}
        >
          {pos.pnl_pct >= 0 ? "+" : ""}
          {pos.pnl_pct.toFixed(1)}%
        </span>
      </div>

      {/* Bottom metrics */}
      <div className="grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-2.5 text-[11px]">
        <div>
          <div className="text-slate-500">Qty</div>
          <div className="font-semibold text-slate-200">{pos.quantity}</div>
        </div>
        <div>
          <div className="text-slate-500">Invested</div>
          <div className="font-semibold text-slate-200">
            {formatCurrency(invested, pos.currency)}
          </div>
        </div>
        <div className="text-right">
          <div className="text-slate-500">Entry → LTP</div>
          <div className="font-medium text-slate-200">
            {formatCurrency(pos.entry_price, pos.currency, false, true)} →{" "}
            <span className="text-white">
              {formatCurrency(pos.ltp, pos.currency, false, true)}
            </span>
          </div>
        </div>
      </div>

      {/* Optional Liquidation Distance Bar for Crypto */}
      {pos.liquidation_price && liqDistPct !== null && (
        <div className="mt-2.5 space-y-1 border-t border-slate-800/60 pt-2 text-[10px]">
          <div className="flex justify-between text-slate-400">
            <span>
              Liq: <strong className="text-slate-200">{formatCurrency(pos.liquidation_price, pos.currency, false, true)}</strong>
            </span>
            <span className={liqDistPct < 10 ? "font-semibold text-rose-400" : "text-slate-400"}>
              {liqDistPct.toFixed(1)}% buffer
            </span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full ${
                liqDistPct < 10 ? "bg-rose-500" : liqDistPct < 25 ? "bg-amber-400" : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, Math.max(6, liqDistPct * 2))}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ExchangeSection({
  title,
  subtitle,
  items,
  emptyText,
  viewMode,
  showLiqColumn = false,
}: {
  title: string;
  subtitle: string;
  items: PositionItem[];
  emptyText: string;
  viewMode: "CARDS" | "HEATMAP" | "TABLE";
  showLiqColumn?: boolean;
}) {
  const totalInvested = items.reduce((acc, pos) => {
    const inv =
      pos.notional_value && pos.notional_value > 0
        ? pos.notional_value
        : Math.abs(pos.quantity) * pos.entry_price;
    return acc + inv;
  }, 0);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3">
        <h2 className="text-sm font-semibold text-white">
          {title}{" "}
          <span className="ml-1 text-xs font-normal text-slate-400">({items.length})</span>
        </h2>
        <p className="text-[11px] text-slate-500">{subtitle}</p>
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">{emptyText}</div>
      ) : viewMode === "CARDS" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((pos) => (
            <PositionCard key={pos.id} pos={pos} />
          ))}
        </div>
      ) : viewMode === "HEATMAP" ? (
        <div className="flex flex-wrap gap-2.5">
          {items.map((pos) => {
            const inv =
              pos.notional_value && pos.notional_value > 0
                ? pos.notional_value
                : Math.abs(pos.quantity) * pos.entry_price;
            const weight = totalInvested > 0 ? inv / totalInvested : 1 / items.length;
            const grow = Math.max(1, Math.round(weight * 100));
            return (
              <div
                key={pos.id}
                style={{ flexGrow: grow, flexBasis: "32%", minWidth: "180px" }}
                className={`rounded-xl border p-3 transition hover:brightness-110 ${heatTileClass(
                  pos.pnl_pct
                )}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-white">{pos.symbol}</div>
                    <div className="text-[10px] text-slate-400">
                      {pos.side} · {pos.quantity} qty
                    </div>
                  </div>
                  <span className={`shrink-0 text-xs font-bold ${pnlColorClass(pos.total_pnl)}`}>
                    {pos.pnl_pct >= 0 ? "+" : ""}
                    {pos.pnl_pct.toFixed(1)}%
                  </span>
                </div>
                <div className={`mt-2 text-lg font-bold ${pnlColorClass(pos.total_pnl)}`}>
                  {formatCurrency(pos.total_pnl, pos.currency, true)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="pb-2 pr-2 font-medium">Symbol</th>
                <th className="pb-2 pr-2 font-medium">Side</th>
                <th className="pb-2 pr-2 text-right font-medium">Qty</th>
                <th className="pb-2 pr-2 text-right font-medium">Invested</th>
                <th className="pb-2 pr-2 text-right font-medium">Entry → LTP</th>
                {showLiqColumn && <th className="pb-2 pr-2 text-right font-medium">Liq Buffer</th>}
                <th className="pb-2 text-right font-medium">PnL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {items.map((pos) => {
                const invested =
                  pos.notional_value && pos.notional_value > 0
                    ? pos.notional_value
                    : Math.abs(pos.quantity) * pos.entry_price;
                const liqDistPct =
                  pos.liquidation_price && pos.ltp > 0
                    ? Math.abs((pos.ltp - pos.liquidation_price) / pos.ltp) * 100
                    : null;
                return (
                  <tr key={pos.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-white">{pos.symbol}</div>
                      <div className="text-[11px] text-slate-500">{pos.segment}</div>
                    </td>
                    <td className="py-2.5 pr-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                          pos.side === "LONG"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {pos.side}
                      </span>
                    </td>
                    <td className="py-2.5 pr-2 text-right text-slate-200">{pos.quantity}</td>
                    <td className="py-2.5 pr-2 text-right text-slate-300">
                      {formatCurrency(invested, pos.currency)}
                    </td>
                    <td className="py-2.5 pr-2 text-right text-slate-300">
                      {formatCurrency(pos.entry_price, pos.currency, false, true)} →{" "}
                      <span className="font-medium text-white">
                        {formatCurrency(pos.ltp, pos.currency, false, true)}
                      </span>
                    </td>
                    {showLiqColumn && (
                      <td className="py-2.5 pr-2 text-right">
                        {liqDistPct !== null ? (
                          <div className="inline-flex flex-col items-end gap-1">
                            <span
                              className={`text-[11px] font-medium ${
                                liqDistPct < 10
                                  ? "text-rose-400"
                                  : liqDistPct < 25
                                    ? "text-amber-400"
                                    : "text-emerald-400"
                              }`}
                            >
                              {liqDistPct.toFixed(1)}%
                            </span>
                            <div className="h-1 w-14 overflow-hidden rounded-full bg-slate-800">
                              <div
                                className={`h-full rounded-full ${
                                  liqDistPct < 10
                                    ? "bg-rose-500"
                                    : liqDistPct < 25
                                      ? "bg-amber-400"
                                      : "bg-emerald-500"
                                }`}
                                style={{ width: `${Math.min(100, Math.max(8, liqDistPct * 2))}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-600">--</span>
                        )}
                      </td>
                    )}
                    <td className={`py-2.5 text-right font-semibold ${pnlColorClass(pos.total_pnl)}`}>
                      <div>{formatCurrency(pos.total_pnl, pos.currency, true)}</div>
                      <div className="text-[11px] font-normal opacity-80">
                        {pos.pnl_pct >= 0 ? "+" : ""}
                        {pos.pnl_pct.toFixed(1)}%
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function PositionsTable({ positions, orders = [] }: Props) {
  const [viewMode, setViewMode] = useState<"CARDS" | "HEATMAP" | "TABLE">("CARDS");
  const zerodhaPositions = positions.filter((p) => p.exchange === "Zerodha");
  const deltaPositions = positions.filter((p) => p.exchange === "Delta");

  const pulse = useMemo(() => {
    const sortedByPct = [...positions].sort((a, b) => b.pnl_pct - a.pnl_pct);
    const best = sortedByPct[0] ?? null;
    const worst = sortedByPct[sortedByPct.length - 1] ?? null;
    const longs = positions.filter((p) => p.side === "LONG").length;
    const shorts = positions.filter((p) => p.side === "SHORT").length;
    const rejected = orders.filter((o) => o.is_rejected).length;
    const filled = orders.length - rejected;
    const fillRate = orders.length > 0 ? (filled / orders.length) * 100 : 100;
    return { best, worst, longs, shorts, filled, rejected, fillRate };
  }, [positions, orders]);

  return (
    <div className="space-y-3">
      {/* Portfolio Pulse Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Top Gainer</span>
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          {pulse.best ? (
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="truncate text-xs font-bold text-white">{pulse.best.symbol}</span>
              <span className={`text-sm font-bold ${pnlColorClass(pulse.best.total_pnl)}`}>
                {formatCurrency(pulse.best.total_pnl, pulse.best.currency, true)}
              </span>
            </div>
          ) : (
            <div className="mt-1 text-xs text-slate-500">No active positions</div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Top Loser</span>
            <TrendingDown className="h-3.5 w-3.5 text-rose-400" />
          </div>
          {pulse.worst ? (
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="truncate text-xs font-bold text-white">{pulse.worst.symbol}</span>
              <span className={`text-sm font-bold ${pnlColorClass(pulse.worst.total_pnl)}`}>
                {formatCurrency(pulse.worst.total_pnl, pulse.worst.currency, true)}
              </span>
            </div>
          ) : (
            <div className="mt-1 text-xs text-slate-500">No active positions</div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Long vs Short</span>
            <span className="font-semibold text-slate-200">
              {pulse.longs}L / {pulse.shorts}S
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            {positions.length > 0 && (
              <div className="flex h-full w-full">
                <div
                  className="h-full bg-emerald-500"
                  style={{ width: `${(pulse.longs / positions.length) * 100}%` }}
                />
                <div
                  className="h-full bg-rose-500"
                  style={{ width: `${(pulse.shorts / positions.length) * 100}%` }}
                />
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Order Execution</span>
            <span className="font-semibold text-slate-200">
              {pulse.filled} OK · {pulse.rejected} Rej
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full ${
                pulse.rejected > 0 ? "bg-amber-400" : "bg-emerald-500"
              }`}
              style={{ width: `${pulse.fillRate}%` }}
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("CARDS")}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
              viewMode === "CARDS"
                ? "bg-slate-800 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Cards
          </button>
          <button
            type="button"
            onClick={() => setViewMode("HEATMAP")}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
              viewMode === "HEATMAP"
                ? "bg-slate-800 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            Heatmap
          </button>
          <button
            type="button"
            onClick={() => setViewMode("TABLE")}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
              viewMode === "TABLE"
                ? "bg-slate-800 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Table
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ExchangeSection
          title="Zerodha Positions"
          subtitle="MCX · Nifty & Stock Options · Intraday Stocks (INR)"
          items={zerodhaPositions}
          emptyText="No open Zerodha positions."
          viewMode={viewMode}
        />
        <ExchangeSection
          title="Delta Exchange Positions"
          subtitle="Crypto Futures (USD)"
          items={deltaPositions}
          emptyText="No open Delta positions."
          viewMode={viewMode}
          showLiqColumn
        />
      </div>
    </div>
  );
}
