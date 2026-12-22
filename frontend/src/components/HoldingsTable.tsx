import { useMemo, useState } from "react";
import type { HoldingItem } from "../types";
import { formatCurrency, formatMoney, formatPct, pnlColorClass } from "../utils/format";
import { TreemapHeatmap, type TreemapItem } from "./TreemapHeatmap";
import { Card, DataTable, ListRow, Pnl, Segmented, type Column } from "./ui";

type SizeBy = "OVERALL_PNL" | "CURRENT" | "INVESTED" | "DAY_PNL";
type ColorBy = "OVERALL" | "DAY";
type GroupBy = "NONE" | "EXCHANGE";

const VIEWS = [
  ["TABLE", "Table"],
  ["HEATMAP", "Heatmap"],
] as const;

const COLUMNS: Column[] = [
  { label: "Stock", left: true },
  { label: "Qty" },
  { label: "Avg" },
  { label: "Last" },
  { label: "Invested" },
  { label: "Value" },
  { label: "Today" },
  { label: "%" },
  { label: "Overall" },
];

const inr = (value: number, sign = false) => formatMoney(value, "INR", sign);

function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-[15px]">
      <span className="text-soft">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-11 rounded-[11px] bg-raised px-2 md:h-[38px]"
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function HoldingsTable({ holdings }: { holdings: HoldingItem[] }) {
  const [view, setView] = useState<"TABLE" | "HEATMAP">("TABLE");
  const [sizeBy, setSizeBy] = useState<SizeBy>("OVERALL_PNL");
  const [colorBy, setColorBy] = useState<ColorBy>("OVERALL");
  const [groupBy, setGroupBy] = useState<GroupBy>("NONE");

  const sum = (pick: (h: HoldingItem) => number) => holdings.reduce((acc, h) => acc + pick(h), 0);
  const invested = sum((h) => h.invested_value);
  const current = sum((h) => h.current_value);
  const today = sum((h) => h.day_pnl);
  const overall = sum((h) => h.overall_pnl);
  const overallPct = invested > 0 ? (overall / invested) * 100 : 0;

  const treemapItems = useMemo<TreemapItem[]>(
    () =>
      holdings.map((h) => {
        const prevValue = h.current_value - h.day_pnl;
        const dayPct = prevValue > 0 ? (h.day_pnl / prevValue) * 100 : 0;
        const size = {
          CURRENT: h.current_value,
          INVESTED: h.invested_value,
          DAY_PNL: Math.abs(h.day_pnl),
          OVERALL_PNL: Math.abs(h.overall_pnl),
        }[sizeBy];
        const byDay = colorBy === "DAY";
        return {
          id: `${h.exchange}-${h.symbol}`,
          label: h.symbol,
          group: groupBy === "EXCHANGE" ? h.exchange || "Holdings" : "All holdings",
          value: Math.max(size, 1),
          changePct: byDay ? dayPct : h.pnl_pct,
          primaryText: inr(byDay ? h.day_pnl : h.overall_pnl, true),
          subtitle: `${h.quantity} shares, ${inr(h.current_value)}`,
          tooltipRows: [
            { label: "Exchange", value: h.exchange },
            { label: "Share of value", value: `${current > 0 ? ((h.current_value / current) * 100).toFixed(1) : "0.0"}%` },
            { label: "Average", value: formatCurrency(h.average_price, "INR") },
            { label: "Last", value: formatCurrency(h.ltp, "INR") },
            { label: "Invested", value: inr(h.invested_value) },
            { label: "Value", value: inr(h.current_value) },
            {
              label: "Today",
              value: `${inr(h.day_pnl, true)} (${formatPct(dayPct)})`,
              tone: h.day_pnl >= 0 ? "pos" : "neg",
            },
            {
              label: "Overall",
              value: `${inr(h.overall_pnl, true)} (${formatPct(h.pnl_pct)})`,
              tone: h.overall_pnl >= 0 ? "pos" : "neg",
            },
          ],
        };
      }),
    [holdings, current, sizeBy, colorBy, groupBy]
  );

  if (holdings.length === 0) {
    return <Card className="text-soft">No stock holdings found</Card>;
  }

  return (
    <div className="space-y-3.5">
      <Card>
        <h2 className="text-lg font-semibold">
          Holdings <span className="font-normal">overall PnL</span>
        </h2>
        <Pnl
          value={overall}
          className="text-[40px]/[1.2] font-extrabold tracking-[-0.02em] md:text-[56px]/[1.15] min-[1102px]:text-[68px]/[1.15]"
        >
          {inr(overall, true)}
        </Pnl>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2.5 md:gap-x-14">
          {(
            [
              ["Today", inr(today, true)],
              ["Return", formatPct(overallPct)],
              ["Invested", inr(invested)],
              ["Value", inr(current)],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm">{label}</dt>
              <dd className="font-bold md:text-lg">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="text-[19px] font-bold">Stocks</h2>
          <Segmented label="Holdings view" options={VIEWS} value={view} onChange={setView} />
        </div>

        {view === "HEATMAP" ? (
          <>
            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2">
              <Select
                label="Size"
                value={sizeBy}
                options={[
                  ["OVERALL_PNL", "Overall PnL"],
                  ["CURRENT", "Current value"],
                  ["INVESTED", "Invested"],
                  ["DAY_PNL", "Today"],
                ]}
                onChange={(next) => {
                  setSizeBy(next);
                  // Keep colour and text on the same PnL basis as the size so tiles read consistently.
                  if (next === "DAY_PNL") setColorBy("DAY");
                  else if (next === "OVERALL_PNL") setColorBy("OVERALL");
                }}
              />
              <Select
                label="Colour"
                value={colorBy}
                options={[
                  ["OVERALL", "Overall"],
                  ["DAY", "Today"],
                ]}
                onChange={(next) => {
                  setColorBy(next);
                  if (next === "DAY" && sizeBy === "OVERALL_PNL") setSizeBy("DAY_PNL");
                  else if (next === "OVERALL" && sizeBy === "DAY_PNL") setSizeBy("OVERALL_PNL");
                }}
              />
              <Select
                label="Group"
                value={groupBy}
                options={[
                  ["NONE", "All"],
                  ["EXCHANGE", "Exchange"],
                ]}
                onChange={setGroupBy}
              />
            </div>
            <TreemapHeatmap items={treemapItems} height={440} colorScale={colorBy === "DAY" ? "day" : "overall"} />
          </>
        ) : (
          <>
            <div className="max-md:hidden">
              <DataTable columns={COLUMNS} minWidth={680}>
                {holdings.map((h) => (
                  <tr key={`${h.exchange}-${h.symbol}`}>
                    <td className="text-left font-bold" title={h.exchange}>
                      {h.symbol}
                    </td>
                    <td>{h.quantity}</td>
                    <td>{formatCurrency(h.average_price, "INR")}</td>
                    <td>{formatCurrency(h.ltp, "INR")}</td>
                    <td>{inr(h.invested_value)}</td>
                    <td>{inr(h.current_value)}</td>
                    <td className={pnlColorClass(h.day_pnl)}>{inr(h.day_pnl, true)}</td>
                    <td className={pnlColorClass(h.pnl_pct)}>{formatPct(h.pnl_pct)}</td>
                    <td>
                      <Pnl value={h.overall_pnl} className="font-bold">
                        {inr(h.overall_pnl, true)}
                      </Pnl>
                    </td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className="text-left" colSpan={4}>
                    Total
                  </td>
                  <td>{inr(invested)}</td>
                  <td>{inr(current)}</td>
                  <td className={pnlColorClass(today)}>{inr(today, true)}</td>
                  <td className={pnlColorClass(overall)}>{formatPct(overallPct)}</td>
                  <td>
                    <Pnl value={overall}>{inr(overall, true)}</Pnl>
                  </td>
                </tr>
              </DataTable>
            </div>
            <ul className="md:hidden">
              {holdings.map((h) => (
                <ListRow
                  key={`${h.exchange}-${h.symbol}`}
                  title={h.symbol}
                  detail={
                    <>
                      {h.quantity} shares, {inr(h.current_value)}
                      <br />
                      Avg {formatCurrency(h.average_price, "INR")}, last {formatCurrency(h.ltp, "INR")}
                    </>
                  }
                  value={<Pnl value={h.overall_pnl}>{inr(h.overall_pnl, true)}</Pnl>}
                  note={
                    <>
                      {formatPct(h.pnl_pct)}
                      <br />
                      {inr(h.day_pnl, true)} today
                    </>
                  }
                />
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
