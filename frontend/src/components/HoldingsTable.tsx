import { useMemo, useState } from "react";
import { LayoutGrid, Table2 } from "lucide-react";
import type { HoldingItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";
import { TreemapHeatmap, type TreemapItem } from "./TreemapHeatmap";

interface Props {
  holdings: HoldingItem[];
}

export function HoldingsTable({ holdings }: Props) {
  const [viewMode, setViewMode] = useState<"HEATMAP" | "TABLE">("HEATMAP");

  const totalInvested = holdings.reduce((acc, h) => acc + h.invested_value, 0);
  const totalCurrent = holdings.reduce((acc, h) => acc + h.current_value, 0);
  const totalDayPnl = holdings.reduce((acc, h) => acc + h.day_pnl, 0);
  const totalOverallPnl = holdings.reduce((acc, h) => acc + h.overall_pnl, 0);

  const treemapItems = useMemo<TreemapItem[]>(
    () =>
      holdings.map((h) => {
        const weightPct =
          totalCurrent > 0 ? ((h.current_value / totalCurrent) * 100).toFixed(1) : "0.0";
        return {
          id: `${h.exchange}-${h.symbol}`,
          label: h.symbol,
          group: h.exchange || "Holdings",
          value: Math.max(h.current_value, h.invested_value, 1),
          changePct: h.pnl_pct,
          primaryText: formatCurrency(h.overall_pnl, "INR", true),
          subtitle: `${h.quantity} qty · LTP ${formatCurrency(h.ltp, "INR")}`,
          tooltipRows: [
            { label: "Exchange", value: h.exchange },
            { label: "Weight", value: `${weightPct}%` },
            { label: "Qty / Avg", value: `${h.quantity} · ${formatCurrency(h.average_price, "INR")}` },
            { label: "LTP", value: formatCurrency(h.ltp, "INR") },
            { label: "Invested", value: formatCurrency(h.invested_value, "INR") },
            { label: "Current", value: formatCurrency(h.current_value, "INR") },
            {
              label: "Day PnL",
              value: formatCurrency(h.day_pnl, "INR", true),
              tone: h.day_pnl >= 0 ? "pos" : "neg",
            },
            {
              label: "Overall PnL",
              value: formatCurrency(h.overall_pnl, "INR", true),
              tone: h.overall_pnl >= 0 ? "pos" : "neg",
            },
          ],
        };
      }),
    [holdings, totalCurrent]
  );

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
        <TreemapHeatmap
          items={treemapItems}
          height={480}
          emptyText="No Zerodha stock holdings found."
        />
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
