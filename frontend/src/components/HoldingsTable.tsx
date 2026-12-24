import { useMemo, useState } from "react";
import { LayoutGrid, Table2 } from "lucide-react";
import type { HoldingItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";
import { TreemapHeatmap, type TreemapItem } from "./TreemapHeatmap";

type HeatmapSizeBy = "CURRENT" | "INVESTED" | "DAY_PNL" | "OVERALL_PNL";
type HeatmapColorBy = "OVERALL" | "DAY";
type HeatmapGroupBy = "NONE" | "EXCHANGE";

const SIZE_BY_LABELS: Record<HeatmapSizeBy, string> = {
  CURRENT: "Current Value",
  INVESTED: "Invested",
  DAY_PNL: "|Day PnL|",
  OVERALL_PNL: "|Overall PnL|",
};

const COLOR_BY_LABELS: Record<HeatmapColorBy, string> = {
  OVERALL: "Overall %",
  DAY: "Day %",
};

interface Props {
  holdings: HoldingItem[];
}

export function HoldingsTable({ holdings }: Props) {
  const [viewMode, setViewMode] = useState<"HEATMAP" | "TABLE">("HEATMAP");
  const [sizeBy, setSizeBy] = useState<HeatmapSizeBy>("OVERALL_PNL");
  const [colorBy, setColorBy] = useState<HeatmapColorBy>("OVERALL");
  const [groupBy, setGroupBy] = useState<HeatmapGroupBy>("NONE");

  const totalInvested = holdings.reduce((acc, h) => acc + h.invested_value, 0);
  const totalCurrent = holdings.reduce((acc, h) => acc + h.current_value, 0);
  const totalDayPnl = holdings.reduce((acc, h) => acc + h.day_pnl, 0);
  const totalOverallPnl = holdings.reduce((acc, h) => acc + h.overall_pnl, 0);

  const treemapItems = useMemo<TreemapItem[]>(
    () =>
      holdings.map((h) => {
        const weightPct =
          totalCurrent > 0 ? ((h.current_value / totalCurrent) * 100).toFixed(1) : "0.0";
        const prevValue = h.current_value - h.day_pnl;
        const dayPct = prevValue > 0 ? (h.day_pnl / prevValue) * 100 : 0;

        let tileValue = h.current_value;
        if (sizeBy === "INVESTED") tileValue = h.invested_value;
        else if (sizeBy === "DAY_PNL") tileValue = Math.abs(h.day_pnl);
        else if (sizeBy === "OVERALL_PNL") tileValue = Math.abs(h.overall_pnl);

        const isDayColor = colorBy === "DAY";
        const activeChangePct = isDayColor ? dayPct : h.pnl_pct;
        const activePnlText = isDayColor
          ? formatCurrency(h.day_pnl, "INR", true)
          : formatCurrency(h.overall_pnl, "INR", true);

        return {
          id: `${h.exchange}-${h.symbol}`,
          label: h.symbol,
          group: groupBy === "EXCHANGE" ? h.exchange || "Holdings" : "All Holdings",
          value: Math.max(tileValue, 1),
          changePct: activeChangePct,
          primaryText: `${activePnlText} · ${weightPct}% wt`,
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
              value: `${formatCurrency(h.day_pnl, "INR", true)} (${dayPct >= 0 ? "+" : ""}${dayPct.toFixed(2)}%)`,
              tone: h.day_pnl >= 0 ? "pos" : "neg",
            },
            {
              label: "Overall PnL",
              value: `${formatCurrency(h.overall_pnl, "INR", true)} (${h.pnl_pct >= 0 ? "+" : ""}${h.pnl_pct.toFixed(2)}%)`,
              tone: h.overall_pnl >= 0 ? "pos" : "neg",
            },
          ],
        };
      }),
    [holdings, totalCurrent, sizeBy, colorBy, groupBy]
  );

  return (
    <div className="rounded-md border border-slate-800 bg-slate-900/70 p-4">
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
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Size:</span>
              <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
                {(Object.keys(SIZE_BY_LABELS) as HeatmapSizeBy[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setSizeBy(opt);
                      // Keep color/text on the same PnL basis as the size so tiles read consistently.
                      if (opt === "DAY_PNL") setColorBy("DAY");
                      else if (opt === "OVERALL_PNL") setColorBy("OVERALL");
                    }}
                    className={`rounded px-2 py-0.5 font-medium transition ${
                      sizeBy === opt
                        ? "bg-slate-800 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {SIZE_BY_LABELS[opt]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Color:</span>
              <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
                {(Object.keys(COLOR_BY_LABELS) as HeatmapColorBy[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setColorBy(opt);
                      if (opt === "DAY" && sizeBy === "OVERALL_PNL") setSizeBy("DAY_PNL");
                      else if (opt === "OVERALL" && sizeBy === "DAY_PNL") setSizeBy("OVERALL_PNL");
                    }}
                    className={`rounded px-2 py-0.5 font-medium transition ${
                      colorBy === opt
                        ? "bg-slate-800 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {COLOR_BY_LABELS[opt]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Group:</span>
              <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
                {(
                  [
                    ["NONE", "All"],
                    ["EXCHANGE", "Exchange"],
                  ] as const
                ).map(([opt, label]) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setGroupBy(opt)}
                    className={`rounded px-2 py-0.5 font-medium transition ${
                      groupBy === opt
                        ? "bg-slate-800 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <TreemapHeatmap
            items={treemapItems}
            height={480}
            emptyText="No Zerodha stock holdings found."
            colorScale={colorBy === "DAY" ? "day" : "overall"}
            hintText={`Sized by ${SIZE_BY_LABELS[sizeBy]} · Colored by ${COLOR_BY_LABELS[colorBy]}`}
          />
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
                    <div className="text-xs text-slate-500">{h.exchange}</div>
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
                    <div className="text-xs font-normal opacity-80">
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
