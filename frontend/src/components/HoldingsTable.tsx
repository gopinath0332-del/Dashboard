import { useState } from "react";
import { LayoutGrid, Table2 } from "lucide-react";
import type { HoldingItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";

interface Props {
  holdings: HoldingItem[];
}

function heatTileClass(pnlPct: number): string {
  if (pnlPct >= 5) return "border-emerald-500/50 bg-emerald-950/70";
  if (pnlPct > 0) return "border-emerald-500/30 bg-emerald-950/35";
  if (pnlPct <= -5) return "border-rose-500/50 bg-rose-950/70";
  if (pnlPct < 0) return "border-rose-500/30 bg-rose-950/35";
  return "border-slate-800 bg-slate-950/60";
}

export function HoldingsTable({ holdings }: Props) {
  const [viewMode, setViewMode] = useState<"HEATMAP" | "TABLE">("HEATMAP");

  const totalInvested = holdings.reduce((acc, h) => acc + h.invested_value, 0);
  const totalCurrent = holdings.reduce((acc, h) => acc + h.current_value, 0);
  const totalDayPnl = holdings.reduce((acc, h) => acc + h.day_pnl, 0);
  const totalOverallPnl = holdings.reduce((acc, h) => acc + h.overall_pnl, 0);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Zerodha Stock Holdings (Demat / CNC){" "}
            <span className="ml-1 text-xs font-normal text-slate-400">
              ({holdings.length})
            </span>
          </h2>
          {holdings.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-4 text-xs text-slate-400">
              <span>
                Invested:{" "}
                <strong className="text-slate-200">{formatCurrency(totalInvested, "INR")}</strong>
              </span>
              <span>
                Current:{" "}
                <strong className="text-white">{formatCurrency(totalCurrent, "INR")}</strong>
              </span>
              <span>
                Day PnL:{" "}
                <strong className={pnlColorClass(totalDayPnl)}>
                  {formatCurrency(totalDayPnl, "INR", true)}
                </strong>
              </span>
              <span>
                Overall PnL:{" "}
                <strong className={pnlColorClass(totalOverallPnl)}>
                  {formatCurrency(totalOverallPnl, "INR", true)}
                </strong>
              </span>
            </div>
          )}
        </div>

        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("HEATMAP")}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
              viewMode === "HEATMAP"
                ? "bg-slate-800 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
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

      {holdings.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">
          No Zerodha stock holdings found.
        </div>
      ) : viewMode === "HEATMAP" ? (
        <div className="flex flex-wrap gap-2.5">
          {[...holdings]
            .sort((a, b) => b.current_value - a.current_value)
            .map((h) => {
              const weight = totalCurrent > 0 ? h.current_value / totalCurrent : 1 / holdings.length;
              const grow = Math.max(1, Math.round(weight * 100));
              const basisPct = Math.min(48, Math.max(18, Math.round(weight * 140)));
              return (
                <div
                  key={`${h.exchange}-${h.symbol}`}
                  style={{ flexGrow: grow, flexBasis: `${basisPct}%`, minWidth: "185px" }}
                  className={`rounded-xl border p-3.5 transition hover:brightness-110 ${heatTileClass(
                    h.pnl_pct
                  )}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-white">{h.symbol}</span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {(weight * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {h.quantity} qty · LTP {formatCurrency(h.ltp, "INR")}
                      </div>
                    </div>
                    <span className={`text-xs font-bold ${pnlColorClass(h.overall_pnl)}`}>
                      {h.pnl_pct >= 0 ? "+" : ""}
                      {h.pnl_pct.toFixed(2)}%
                    </span>
                  </div>

                  <div className={`mt-3 text-xl font-bold ${pnlColorClass(h.overall_pnl)}`}>
                    {formatCurrency(h.overall_pnl, "INR", true)}
                  </div>

                  <div className="mt-2 grid grid-cols-3 gap-1 border-t border-white/10 pt-2 text-[11px] text-slate-300">
                    <div>
                      <div className="text-[10px] text-slate-400">Inv</div>
                      <div>{formatCurrency(h.invested_value, "INR")}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Current</div>
                      <div className="font-medium text-white">{formatCurrency(h.current_value, "INR")}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400">Day</div>
                      <div className={pnlColorClass(h.day_pnl)}>
                        {formatCurrency(h.day_pnl, "INR", true)}
                      </div>
                    </div>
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
                <th className="pb-2 pr-3 font-medium">Symbol</th>
                <th className="pb-2 pr-3 text-right font-medium">Qty</th>
                <th className="pb-2 pr-3 text-right font-medium">Avg Price</th>
                <th className="pb-2 pr-3 text-right font-medium">LTP</th>
                <th className="pb-2 pr-3 text-right font-medium">Invested</th>
                <th className="pb-2 pr-3 text-right font-medium">Current Value</th>
                <th className="pb-2 pr-3 text-right font-medium">Day PnL</th>
                <th className="pb-2 text-right font-medium">Overall PnL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {holdings.map((h) => (
                <tr key={`${h.exchange}-${h.symbol}`} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-white">{h.symbol}</div>
                    <div className="text-[11px] text-slate-500">{h.exchange}</div>
                  </td>
                  <td className="py-2.5 pr-3 text-right text-slate-200">{h.quantity}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-300">
                    {formatCurrency(h.average_price, "INR")}
                  </td>
                  <td className="py-2.5 pr-3 text-right text-slate-200">
                    {formatCurrency(h.ltp, "INR")}
                  </td>
                  <td className="py-2.5 pr-3 text-right text-slate-300">
                    {formatCurrency(h.invested_value, "INR")}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-medium text-white">
                    {formatCurrency(h.current_value, "INR")}
                  </td>
                  <td className={`py-2.5 pr-3 text-right font-medium ${pnlColorClass(h.day_pnl)}`}>
                    {formatCurrency(h.day_pnl, "INR", true)}
                  </td>
                  <td className={`py-2.5 text-right font-semibold ${pnlColorClass(h.overall_pnl)}`}>
                    <div>{formatCurrency(h.overall_pnl, "INR", true)}</div>
                    <div className="text-[11px] font-normal opacity-80">
                      {h.pnl_pct >= 0 ? "+" : ""}
                      {h.pnl_pct.toFixed(2)}%
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
