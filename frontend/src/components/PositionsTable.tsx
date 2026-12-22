import { useMemo, useState } from "react";
import type { PositionItem } from "../types";
import { STOP_NEAR_PCT, stopNeedsAttention } from "../utils/alerts";
import { formatCurrency, formatMoney, formatPct, pnlColorClass } from "../utils/format";
import { holdingLabel, investedAmount, openPnlPct, stopDistancePct } from "../utils/positions";
import { readableSymbol } from "../utils/symbol";
import { TreemapHeatmap, type TreemapItem } from "./TreemapHeatmap";
import { Card, DataTable, Pnl, Segmented, type Column } from "./ui";

type ViewMode = "TILES" | "HEATMAP" | "TABLE";

const VIEWS = [
  ["TILES", "Tiles"],
  ["HEATMAP", "Heatmap"],
  ["TABLE", "Table"],
] as const;

const sideLabel = (pos: PositionItem) => (pos.side === "LONG" ? "Long" : "Short");
const price = (value: number, pos: PositionItem) => formatCurrency(value, pos.currency, false, true);

function PositionName({ pos }: { pos: PositionItem }) {
  const { name, expiry } = readableSymbol(pos.symbol, pos.exchange);
  const extra = pos.leverage ? `${pos.leverage}x` : expiry;
  return (
    <span title={[pos.symbol, pos.segment, pos.product].filter(Boolean).join(", ")}>
      <b>{name}</b> {extra}
    </span>
  );
}

const HELD_AT_LEAST = "Held at least this long: the entry is older than the dashboard's records";

function StopLoss({ pos }: { pos: PositionItem }) {
  const distance = stopDistancePct(pos);
  const pill = "rounded-full bg-alert px-2.5 py-0.5 font-bold text-alert-ink";
  if (!pos.stop_loss_price || distance === null) {
    return (
      <div className="mt-3 text-[15px]">
        <span className={`inline-block ${pill}`}>No stop-loss found</span>
      </div>
    );
  }
  const near = distance < STOP_NEAR_PCT;
  return (
    <div className="mt-3 text-[15px]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span>
          {pos.stop_loss_trailing ? "Trailing SL" : "SL"} <b>{price(pos.stop_loss_price, pos)}</b>
        </span>
        <span className={near ? pill : "font-bold"}>{distance > 0 ? `${distance.toFixed(1)}% away` : "Stop crossed"}</span>
        {pos.stop_loss_pnl != null && (
          <span title="PnL if the stop fills at its price, before fees and slippage">
            <b>{formatMoney(pos.stop_loss_pnl, pos.currency, true)}</b> at stop
          </span>
        )}
      </div>
      {/* Same scale on every position so bars compare: empty = stop hit, full = 20%+ away */}
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
        <div
          className={`h-full rounded-full ${near ? "bg-alert" : "bg-fill"}`}
          style={{ width: `${Math.min(100, Math.max(0, distance * 5))}%` }}
        />
      </div>
    </div>
  );
}

function PositionTile({ pos }: { pos: PositionItem }) {
  const held = holdingLabel(pos);
  return (
    <article className="min-w-0 rounded-[20px] bg-card p-[18px] min-[1102px]:min-h-[180px]">
      <div className="flex justify-between gap-2">
        <h3 className="min-w-0 text-[17px] break-words">
          <PositionName pos={pos} />
        </h3>
        <b>{formatPct(openPnlPct(pos))}</b>
      </div>
      <Pnl value={pos.unrealized_pnl} className="text-[34px]/[1.25] font-extrabold tracking-[-0.01em] md:text-4xl/[1.25]">
        {formatMoney(pos.unrealized_pnl, pos.currency, true)}
      </Pnl>
      <div className="flex flex-wrap gap-x-3.5 text-[15px]">
        <span>
          {sideLabel(pos)} {Math.abs(pos.quantity)}
        </span>
        <span>{formatMoney(investedAmount(pos), pos.currency)} invested</span>
        {held && (
          <span title={pos.holding_days_at_least ? HELD_AT_LEAST : "Calendar days since entry (IST)"}>
            {held === "Today" ? held : `${held} held`}
          </span>
        )}
      </div>
      {pos.exchange === "Delta" && <StopLoss pos={pos} />}
    </article>
  );
}

const BASE_COLUMNS: Column[] = [
  { label: "Position", left: true },
  { label: "Side", left: true },
  { label: "Qty" },
  { label: "Entry" },
  { label: "Last" },
  { label: "Invested" },
  { label: "Held" },
];
const STOP_COLUMNS: Column[] = [{ label: "Stop-loss" }, { label: "Away" }, { label: "At stop" }];
const PNL_COLUMNS: Column[] = [{ label: "%" }, { label: "Open PnL" }];

function PositionRows({ exchange, positions }: { exchange: "Zerodha" | "Delta"; positions: PositionItem[] }) {
  const stops = exchange === "Delta";
  return (
    <Card>
      <h3 className="mb-3 text-[19px] font-bold">{exchange}</h3>
      <DataTable
        columns={[...BASE_COLUMNS, ...(stops ? STOP_COLUMNS : []), ...PNL_COLUMNS]}
        minWidth={stops ? 980 : 760}
      >
        {positions.map((pos) => {
          const distance = stopDistancePct(pos);
          const warn = stopNeedsAttention(pos) ? "font-bold text-warn" : "";
          return (
            <tr key={pos.id}>
              <td className="text-left">
                <PositionName pos={pos} />
              </td>
              <td className="text-left">{sideLabel(pos)}</td>
              <td>{Math.abs(pos.quantity)}</td>
              <td>{price(pos.entry_price, pos)}</td>
              <td>{price(pos.ltp, pos)}</td>
              <td>{formatMoney(investedAmount(pos), pos.currency)}</td>
              <td title={pos.holding_days_at_least ? HELD_AT_LEAST : undefined}>{holdingLabel(pos) ?? "--"}</td>
              {stops && (
                <>
                  <td className={distance === null ? warn : ""}>
                    {pos.stop_loss_price
                      ? `${price(pos.stop_loss_price, pos)}${pos.stop_loss_trailing ? " trailing" : ""}`
                      : "Not found"}
                  </td>
                  <td className={distance === null ? "" : warn}>
                    {distance === null ? "--" : distance > 0 ? `${distance.toFixed(1)}%` : "Crossed"}
                  </td>
                  <td className={pnlColorClass(pos.stop_loss_pnl ?? 0)}>
                    {pos.stop_loss_pnl == null ? "--" : formatMoney(pos.stop_loss_pnl, pos.currency, true)}
                  </td>
                </>
              )}
              <td className={pnlColorClass(pos.unrealized_pnl)}>{formatPct(openPnlPct(pos))}</td>
              <td>
                <Pnl value={pos.unrealized_pnl} className="font-bold">
                  {formatMoney(pos.unrealized_pnl, pos.currency, true)}
                </Pnl>
              </td>
            </tr>
          );
        })}
      </DataTable>
    </Card>
  );
}

function PositionHeatmap({ positions }: { positions: PositionItem[] }) {
  const items = useMemo<TreemapItem[]>(() => {
    const total = positions.reduce((sum, p) => sum + investedAmount(p), 0);
    return positions.map((pos) => {
      const invested = investedAmount(pos);
      const { name, expiry } = readableSymbol(pos.symbol, pos.exchange);
      return {
        id: pos.id,
        label: name,
        group: pos.exchange,
        value: Math.max(invested, 1),
        changePct: openPnlPct(pos),
        primaryText: formatMoney(pos.unrealized_pnl, pos.currency, true),
        subtitle: `${sideLabel(pos)} ${Math.abs(pos.quantity)}${expiry ? `, ${expiry}` : ""}`,
        tooltipRows: [
          { label: "Invested", value: formatMoney(invested, pos.currency) },
          { label: "Share of invested", value: `${total > 0 ? ((invested / total) * 100).toFixed(1) : "0.0"}%` },
          { label: "Entry", value: price(pos.entry_price, pos) },
          { label: "Last", value: price(pos.ltp, pos) },
          { label: "Held", value: holdingLabel(pos) ?? "--" },
          { label: "Realized", value: formatMoney(pos.realized_pnl, pos.currency, true) },
          {
            label: "Open PnL",
            value: formatMoney(pos.unrealized_pnl, pos.currency, true),
            tone: pos.unrealized_pnl >= 0 ? "pos" : "neg",
          },
        ],
      };
    });
  }, [positions]);
  return <TreemapHeatmap items={items} height={340} hintText="Size shows the amount invested, colour shows the return" />;
}

export function PositionsTable({ positions }: { positions: PositionItem[] }) {
  const [view, setView] = useState<ViewMode>("TILES");
  const groups = (["Zerodha", "Delta"] as const).map((exchange) => ({
    exchange,
    items: positions.filter((p) => p.exchange === exchange),
  }));

  return (
    <section>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="text-[19px] font-bold">Positions</h2>
        <Segmented label="Position view" options={VIEWS} value={view} onChange={setView} />
      </div>
      <div
        className={`grid items-start gap-3.5 ${view === "TABLE" ? "grid-cols-1" : "md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"}`}
      >
        {groups.map(({ exchange, items }) =>
          items.length === 0 ? (
            <Card key={exchange} className="text-soft">
              No open {exchange} positions
            </Card>
          ) : view === "TABLE" ? (
            <PositionRows key={exchange} exchange={exchange} positions={items} />
          ) : view === "HEATMAP" ? (
            <PositionHeatmap key={exchange} positions={items} />
          ) : (
            <div key={exchange} className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-3.5">
              {items.map((pos) => (
                <PositionTile key={pos.id} pos={pos} />
              ))}
            </div>
          )
        )}
      </div>
    </section>
  );
}
