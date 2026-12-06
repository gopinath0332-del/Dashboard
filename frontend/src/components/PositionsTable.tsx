import { useState } from "react";
import type { PositionItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";

interface Props {
  positions: PositionItem[];
}

const SEGMENTS = ["ALL", "MCX", "OPTIONS", "STOCKS", "CRYPTO"] as const;

export function PositionsTable({ positions }: Props) {
  const [filter, setFilter] = useState<(typeof SEGMENTS)[number]>("ALL");

  const filtered =
    filter === "ALL" ? positions : positions.filter((p) => p.segment === filter);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-white">
          Live Positions{" "}
          <span className="ml-1 text-xs font-normal text-slate-400">
            ({filtered.length})
          </span>
        </h2>

        <div className="flex flex-wrap gap-1">
          {SEGMENTS.map((seg) => (
            <button
              key={seg}
              type="button"
              onClick={() => setFilter(seg)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                filter === seg
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              {seg}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="pb-2 pr-3 font-medium">Bot / Seg</th>
              <th className="pb-2 pr-3 font-medium">Symbol</th>
              <th className="pb-2 pr-3 font-medium">Side</th>
              <th className="pb-2 pr-3 text-right font-medium">Qty</th>
              <th className="pb-2 pr-3 text-right font-medium">Entry</th>
              <th className="pb-2 pr-3 text-right font-medium">LTP / Mark</th>
              <th className="pb-2 pr-3 text-right font-medium">PnL</th>
              <th className="pb-2 text-right font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-6 text-center text-slate-500">
                  No positions in {filter}.
                </td>
              </tr>
            ) : (
              filtered.map((pos) => (
                <tr key={pos.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-200">{pos.bot_name}</div>
                    <div className="text-[11px] text-slate-500">
                      {pos.exchange} · {pos.segment}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 font-semibold text-white">{pos.symbol}</td>
                  <td className="py-2.5 pr-3">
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
                  <td className="py-2.5 pr-3 text-right text-slate-200">{pos.quantity}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-300">
                    {formatCurrency(pos.entry_price, pos.currency)}
                  </td>
                  <td className="py-2.5 pr-3 text-right text-slate-200">
                    {formatCurrency(pos.ltp, pos.currency)}
                  </td>
                  <td className={`py-2.5 pr-3 text-right font-semibold ${pnlColorClass(pos.total_pnl)}`}>
                    <div>{formatCurrency(pos.total_pnl, pos.currency, true)}</div>
                    <div className="text-[11px] font-normal opacity-80">
                      {pos.pnl_pct >= 0 ? "+" : ""}
                      {pos.pnl_pct.toFixed(2)}%
                    </div>
                  </td>
                  <td className="py-2.5 text-right text-[11px] text-slate-400">
                    {pos.segment === "OPTIONS" && pos.option_type && (
                      <span>
                        {pos.strike} {pos.option_type}
                        {pos.expiry ? ` · ${pos.expiry}` : ""}
                      </span>
                    )}
                    {pos.segment === "CRYPTO" && (
                      <span>
                        {pos.leverage ? `${pos.leverage}x` : ""}
                        {pos.liquidation_price
                          ? ` · Liq ${formatCurrency(pos.liquidation_price, "USD")}`
                          : ""}
                      </span>
                    )}
                    {(pos.segment === "MCX" || pos.segment === "STOCKS") && pos.product && (
                      <span>{pos.product}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
