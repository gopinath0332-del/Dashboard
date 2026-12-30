import { Fragment, useMemo, useState } from "react";
import { LayoutGrid, Table2 } from "lucide-react";
import type { HoldingItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";
import { groupBySector, sumHoldings } from "../utils/holdings";
import { STICKY_COL } from "../utils/tableStyles";
import { TreemapHeatmap, type TreemapItem } from "./TreemapHeatmap";

type HeatmapSizeBy = "CURRENT" | "INVESTED" | "DAY_PNL" | "OVERALL_PNL";
type HeatmapColorBy = "OVERALL" | "DAY";
type HeatmapGroupBy = "NONE" | "SECTOR" | "EXCHANGE";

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

const pctText = (pct: number) => `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;

/** The value columns shared by stock, sector and total rows. */
function ValueCells({ totals }: { totals: ReturnType<typeof sumHoldings> }) {
  return (
    <>
      <td className="border-l border-slate-800 px-3 py-2.5 text-right">
        {formatCurrency(totals.invested, "INR")}
      </td>
      <td className="px-3 py-2.5 text-right">{formatCurrency(totals.current, "INR")}</td>
      <td className={`bg-slate-800/30 px-3 py-2.5 text-right ${pnlColorClass(totals.pnl)}`}>
        {formatCurrency(totals.pnl, "INR", true)}
      </td>
      <td className={`px-3 py-2.5 text-right ${pnlColorClass(totals.pnl)}`}>
        {pctText(totals.pnlPct)}
      </td>
      <td className={`px-3 py-2.5 text-right ${pnlColorClass(totals.dayPnl)}`}>
        {formatCurrency(totals.dayPnl, "INR", true)}
      </td>
      <td className={`px-3 py-2.5 text-right ${pnlColorClass(totals.dayPnl)}`}>
        {pctText(totals.dayPct)}
      </td>
    </>
  );
}

interface Props {
  holdings: HoldingItem[];
}

export function HoldingsTable({ holdings }: Props) {
  const [viewMode, setViewMode] = useState<"HEATMAP" | "TABLE">("TABLE");
  const [sizeBy, setSizeBy] = useState<HeatmapSizeBy>("OVERALL_PNL");
  const [colorBy, setColorBy] = useState<HeatmapColorBy>("OVERALL");
  const [groupBy, setGroupBy] = useState<HeatmapGroupBy>("SECTOR");

  const totals = sumHoldings(holdings);
  const totalCurrent = totals.current;

  const treemapItems = useMemo<TreemapItem[]>(
    () =>
      holdings.map((h) => {
        const weightPct =
          totalCurrent > 0 ? ((h.current_value / totalCurrent) * 100).toFixed(1) : "0.0";
        const { dayPct } = sumHoldings([h]);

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
          group:
            groupBy === "SECTOR"
              ? h.sector
              : groupBy === "EXCHANGE"
                ? h.exchange || "Holdings"
                : "All Holdings",
          value: Math.max(tileValue, 1),
          changePct: activeChangePct,
          primaryText: `${activePnlText} · ${weightPct}% wt`,
          subtitle: `${h.quantity} qty · LTP ${formatCurrency(h.ltp, "INR")}`,
          tooltipRows: [
            { label: "Sector", value: h.sector },
            ...(h.industry ? [{ label: "Industry", value: h.industry }] : []),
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
                <strong className="text-slate-200">{formatCurrency(totals.invested, "INR")}</strong>
              </span>
              <span>
                Current:{" "}
                <strong className="text-white">{formatCurrency(totalCurrent, "INR")}</strong>
              </span>
              <span>
                Day PnL:{" "}
                <strong className={pnlColorClass(totals.dayPnl)}>
                  {formatCurrency(totals.dayPnl, "INR", true)}
                </strong>
              </span>
              <span>
                Overall PnL:{" "}
                <strong className={pnlColorClass(totals.pnl)}>
                  {formatCurrency(totals.pnl, "INR", true)}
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
                    ["SECTOR", "Sector"],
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
        // The height cap makes this box scroll vertically too; the sticky header only works inside it.
        <div className="max-h-[75dvh] overflow-auto [scrollbar-color:var(--color-slate-700)_transparent]">
          <table className="w-full whitespace-nowrap text-left text-xs tabular-nums">
            <thead className="sticky top-0 z-20 bg-slate-900 shadow-[0_1px_var(--color-slate-800)]">
              <tr className="border-b border-slate-800 text-slate-400">
                <th scope="col" className={`${STICKY_COL} px-3 py-2.5 font-medium`}>Instrument</th>
                <th scope="col" className="border-l border-slate-800 px-3 py-2.5 text-right font-medium">Qty.</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Avg. cost</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">LTP</th>
                <th scope="col" className="border-l border-slate-800 px-3 py-2.5 text-right font-medium">Invested</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Cur. val</th>
                <th scope="col" className="bg-slate-800/30 px-3 py-2.5 text-right font-medium">P&amp;L</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Net chg.</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Day P&amp;L</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Day chg.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-200">
              {groupBySector(holdings).map((group) => (
                <Fragment key={group.sector}>
                  <tr className="bg-slate-800/50 font-semibold">
                    <th
                      scope="rowgroup"
                      className={`${STICKY_COL} from-slate-800/50 to-slate-800/50 px-3 py-2.5 font-semibold text-white max-lg:whitespace-normal bg-linear-to-r`}
                    >
                      {group.sector}{" "}
                      <span className="ml-1 font-normal text-slate-400">({group.items.length})</span>
                    </th>
                    <td colSpan={3} />
                    <ValueCells totals={group.totals} />
                  </tr>
                  {group.items.map((h) => (
                    <tr key={`${h.exchange}-${h.symbol}`} className="group hover:bg-slate-800/30">
                      <td className={`${STICKY_COL} from-slate-800/30 to-slate-800/30 py-2.5 pl-6 pr-3 font-medium text-white group-hover:bg-linear-to-r`}>
                        {h.symbol}
                        <span className="ml-1.5 font-normal text-slate-500">{h.exchange}</span>
                        {h.industry && (
                          <div className="font-normal text-slate-500 max-lg:whitespace-normal">{h.industry}</div>
                        )}
                      </td>
                      <td className="border-l border-slate-800 px-3 py-2.5 text-right">
                        {h.t1_quantity > 0 && (
                          <span
                            title="Bought, not yet settled in demat"
                            className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 text-slate-400"
                          >
                            T1: {h.t1_quantity}
                          </span>
                        )}
                        {h.quantity - h.t1_quantity}
                      </td>
                      <td className="px-3 py-2.5 text-right">{formatCurrency(h.average_price, "INR")}</td>
                      <td className="px-3 py-2.5 text-right">{formatCurrency(h.ltp, "INR")}</td>
                      <ValueCells totals={sumHoldings([h])} />
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-700 font-semibold text-white">
                <th scope="row" className={`${STICKY_COL} px-3 py-2.5 font-semibold`}>Total</th>
                <td colSpan={3} />
                <ValueCells totals={totals} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
