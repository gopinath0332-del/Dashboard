import type { PositionItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";

interface Props {
  positions: PositionItem[];
}

function ExchangePositionsCard({
  title,
  subtitle,
  items,
  emptyText,
}: {
  title: string;
  subtitle: string;
  items: PositionItem[];
  emptyText: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-white">
            {title}{" "}
            <span className="ml-1 text-xs font-normal text-slate-400">
              ({items.length})
            </span>
          </h2>
          <p className="text-[11px] text-slate-500">{subtitle}</p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">{emptyText}</div>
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
                <th className="pb-2 text-right font-medium">PnL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {items.map((pos) => (
                <tr key={pos.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-2">
                    <div className="font-semibold text-white">{pos.symbol}</div>
                    <div className="text-[11px] text-slate-500">
                      {pos.segment}
                      {pos.leverage ? ` · ${pos.leverage}x` : ""}
                      {pos.liquidation_price
                        ? ` · Liq ${formatCurrency(pos.liquidation_price, pos.currency, false, true)}`
                        : ""}
                    </div>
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
                    {formatCurrency(
                      pos.notional_value && pos.notional_value > 0
                        ? pos.notional_value
                        : Math.abs(pos.quantity) * pos.entry_price,
                      pos.currency
                    )}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-slate-300">
                    <span>{formatCurrency(pos.entry_price, pos.currency, false, true)}</span>
                    <span className="mx-1 text-slate-600">→</span>
                    <span className="font-medium text-white">
                      {formatCurrency(pos.ltp, pos.currency, false, true)}
                    </span>
                  </td>
                  <td className={`py-2.5 text-right font-semibold ${pnlColorClass(pos.total_pnl)}`}>
                    <div>{formatCurrency(pos.total_pnl, pos.currency, true)}</div>
                    <div className="text-[11px] font-normal opacity-80">
                      {pos.pnl_pct >= 0 ? "+" : ""}
                      {pos.pnl_pct.toFixed(1)}%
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

export function PositionsTable({ positions }: Props) {
  const zerodhaPositions = positions.filter((p) => p.exchange === "Zerodha");
  const deltaPositions = positions.filter((p) => p.exchange === "Delta");

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <ExchangePositionsCard
        title="Zerodha Positions"
        subtitle="MCX · Nifty & Stock Options · Intraday Stocks (INR)"
        items={zerodhaPositions}
        emptyText="No open Zerodha positions."
      />
      <ExchangePositionsCard
        title="Delta Exchange Positions"
        subtitle="Crypto Futures (USD)"
        items={deltaPositions}
        emptyText="No open Delta positions."
      />
    </div>
  );
}
