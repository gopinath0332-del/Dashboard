import { useMemo, useState } from "react";
import { Flame, LayoutGrid, Table2, TrendingDown, TrendingUp } from "lucide-react";
import type { OrderItem, PositionItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";
import {
  holdingLabel,
  nearerExit,
  partialDistancePct,
  pickTopMovers,
  stopDistanceLabel,
  stopDistancePct,
} from "../utils/positions";
import { TreemapHeatmap, type TreemapItem } from "./TreemapHeatmap";

interface Props {
  positions: PositionItem[];
  orders?: OrderItem[];
}

function ExitDistance({ label, nearer, crossed }: { label: string; nearer: boolean; crossed: boolean }) {
  return (
    <span
      className={`font-semibold ${crossed ? "text-rose-400" : "text-slate-200"} ${
        nearer ? "rounded bg-slate-700/70 px-1.5" : ""
      }`}
    >
      {label}
      {nearer && " · nearer"}
    </span>
  );
}

function ExitLevels({ pos }: { pos: PositionItem }) {
  const stopPct = stopDistancePct(pos);
  const partialPct = partialDistancePct(pos);
  const nearer = nearerExit(pos);
  const stopColor =
    stopPct === null || stopPct < 2 ? "bg-rose-500" : stopPct < 5 ? "bg-amber-400" : "bg-emerald-500";
  // Share of the stop-to-partial range already covered: 0 = at the stop, 100 = at the partial exit.
  const stopGap = Math.max(0, stopPct ?? 0);
  const partialGap = Math.max(0, partialPct ?? 0);
  const progress = (stopGap / (stopGap + partialGap || 1)) * 100;

  return (
    <div className="space-y-1">
      {!pos.stop_loss_price || stopPct === null ? (
        <span className="font-medium text-amber-400">No stop-loss found</span>
      ) : (
        <div className="flex flex-wrap justify-between gap-x-2 text-slate-400">
          <span>
            {pos.stop_loss_trailing ? "Trailing SL" : "SL"}:{" "}
            <strong className="text-slate-200">
              {formatCurrency(pos.stop_loss_price, pos.currency, false, true)}
            </strong>
            {pos.stop_loss_pnl != null && (
              <span title="PnL if the stop fills at its price, before fees and slippage">
                {" · at stop "}
                <strong className={pnlColorClass(pos.stop_loss_pnl)}>
                  {formatCurrency(pos.stop_loss_pnl, pos.currency, true)}
                </strong>
              </span>
            )}
          </span>
          <ExitDistance label={stopDistanceLabel(pos, stopPct)} nearer={nearer === "stop" && stopPct > 0} crossed={stopPct <= 0} />
        </div>
      )}
      {pos.partial_exit_price && partialPct !== null && (
        <div className="flex flex-wrap justify-between gap-x-2 text-slate-400">
          <span title="The bot sells part of the position as soon as the live price reaches this">
            Partial:{" "}
            <strong className="text-slate-200">
              {formatCurrency(pos.partial_exit_price, pos.currency, false, true)}
            </strong>
          </span>
          <ExitDistance
            label={partialPct > 0 ? `${partialPct.toFixed(1)}% away` : "Target reached"}
            nearer={nearer === "partial" && partialPct > 0}
            crossed={false}
          />
        </div>
      )}
      {pos.partial_exit_done && <div className="text-emerald-400">Partial exit done</div>}
      {nearer ? (
        /* Left end = stop, right end = partial exit, dot = price now */
        <div
          className="relative mx-1 h-1 rounded-full bg-linear-to-r from-rose-500/50 to-emerald-500/50"
          title="Left end: stop-loss. Right end: partial exit. Dot: price now"
        >
          <div
            className={`absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${stopColor}`}
            style={{ left: `${progress}%` }}
          />
        </div>
      ) : (
        stopPct !== null && (
          /* Same scale on every position so bars compare: empty = stop hit, full = 20%+ away */
          <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full ${stopColor}`}
              style={{ width: `${Math.min(100, Math.max(0, stopPct * 5))}%` }}
            />
          </div>
        )
      )}
    </div>
  );
}

function HoldingDays({ pos }: { pos: PositionItem }) {
  const label = holdingLabel(pos);
  if (!label) return <>--</>;
  return (
    <span
      title={
        pos.holding_days_at_least
          ? "Held at least this long: the entry is older than the dashboard's records"
          : "Calendar days since entry (IST)"
      }
    >
      {label}
    </span>
  );
}

function PositionCard({ pos }: { pos: PositionItem }) {
  const isProfit = pos.total_pnl >= 0;
  const invested =
    pos.notional_value && pos.notional_value > 0
      ? pos.notional_value
      : Math.abs(pos.quantity) * pos.entry_price;

  return (
    <div
      className="rounded-md border border-slate-800 bg-slate-950/70 p-3.5 transition hover:border-slate-700"
    >
      {/* Top row: Symbol + Side */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-white">{pos.symbol}</div>
          <div className="text-xs text-slate-400">
            {pos.segment}
            {pos.leverage ? ` · ${pos.leverage}x` : ""}
            {pos.product ? ` · ${pos.product}` : ""}
          </div>
        </div>
        <span
          className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${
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
      <div className="grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-2.5 text-xs">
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
          <div className="text-slate-500">Held</div>
          <div className="font-semibold text-slate-200">
            <HoldingDays pos={pos} />
          </div>
        </div>
      </div>

      {pos.exchange === "Delta" && (
        <div className="mt-2.5 border-t border-slate-800/60 pt-2 text-xs">
          <ExitLevels pos={pos} />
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
  showStopColumn = false,
}: {
  title: string;
  subtitle: string;
  items: PositionItem[];
  emptyText: string;
  viewMode: "CARDS" | "HEATMAP" | "TABLE";
  showStopColumn?: boolean;
}) {
  const totalInvested = items.reduce((acc, pos) => {
    const inv =
      pos.notional_value && pos.notional_value > 0
        ? pos.notional_value
        : Math.abs(pos.quantity) * pos.entry_price;
    return acc + inv;
  }, 0);

  const treemapItems = useMemo<TreemapItem[]>(
    () =>
      items.map((pos) => {
        const inv =
          pos.notional_value && pos.notional_value > 0
            ? pos.notional_value
            : Math.abs(pos.quantity) * pos.entry_price;
        const weightPct = totalInvested > 0 ? ((inv / totalInvested) * 100).toFixed(1) : "0.0";
        return {
          id: pos.id,
          label: pos.symbol,
          group: pos.segment || pos.exchange,
          value: Math.max(inv, 1),
          changePct: pos.pnl_pct,
          primaryText: formatCurrency(pos.total_pnl, pos.currency, true),
          subtitle: `${pos.side} · ${pos.quantity} qty`,
          tooltipRows: [
            { label: "Segment", value: `${pos.segment}${pos.product ? ` · ${pos.product}` : ""}` },
            { label: "Side / Qty", value: `${pos.side} · ${pos.quantity}` },
            { label: "Held", value: holdingLabel(pos) ?? "--" },
            { label: "Weight", value: `${weightPct}%` },
            { label: "Entry", value: formatCurrency(pos.entry_price, pos.currency, false, true) },
            { label: "LTP", value: formatCurrency(pos.ltp, pos.currency, false, true) },
            { label: "Invested", value: formatCurrency(inv, pos.currency) },
            {
              label: "Total PnL",
              value: formatCurrency(pos.total_pnl, pos.currency, true),
              tone: pos.total_pnl >= 0 ? "pos" : "neg",
            },
          ],
        };
      }),
    [items, totalInvested]
  );

  return (
    <div className="rounded-md border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3">
        <h2 className="text-sm font-semibold text-white">
          {title}{" "}
          <span className="ml-1 text-xs font-normal text-slate-400">({items.length})</span>
        </h2>
        <p className="text-xs text-slate-500">{subtitle}</p>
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
        <TreemapHeatmap items={treemapItems} height={380} emptyText={emptyText} />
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
                {showStopColumn && <th className="pb-2 pl-4 pr-2 font-medium">Stop / partial exit</th>}
                <th className="pb-2 text-right font-medium">PnL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {items.map((pos) => {
                const invested =
                  pos.notional_value && pos.notional_value > 0
                    ? pos.notional_value
                    : Math.abs(pos.quantity) * pos.entry_price;
                return (
                  <tr key={pos.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-white">{pos.symbol}</div>
                      <div className="text-xs text-slate-500">
                        {pos.segment} · <HoldingDays pos={pos} />
                      </div>
                    </td>
                    <td className="py-2.5 pr-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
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
                    {showStopColumn && (
                      <td className="py-2.5 pl-4 pr-2">
                        <ExitLevels pos={pos} />
                      </td>
                    )}
                    <td className={`py-2.5 text-right font-semibold ${pnlColorClass(pos.total_pnl)}`}>
                      <div>{formatCurrency(pos.total_pnl, pos.currency, true)}</div>
                      <div className="text-xs font-normal opacity-80">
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
    const { gainer: best, loser: worst } = pickTopMovers(positions);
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
        <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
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
            <div className="mt-1 text-xs text-slate-500">
              {positions.length === 0 ? "No active positions" : "No positions in profit"}
            </div>
          )}
        </div>

        <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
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
            <div className="mt-1 text-xs text-slate-500">
              {positions.length === 0 ? "No active positions" : "No losers — all in profit"}
            </div>
          )}
        </div>

        <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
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

        <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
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
          showStopColumn
        />
      </div>
    </div>
  );
}
