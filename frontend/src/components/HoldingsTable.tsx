import type { HoldingItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";

interface Props {
  holdings: HoldingItem[];
}

export function HoldingsTable({ holdings }: Props) {
  const totalInvested = holdings.reduce((acc, h) => acc + h.invested_value, 0);
  const totalCurrent = holdings.reduce((acc, h) => acc + h.current_value, 0);
  const totalDayPnl = holdings.reduce((acc, h) => acc + h.day_pnl, 0);
  const totalOverallPnl = holdings.reduce((acc, h) => acc + h.overall_pnl, 0);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Zerodha Stock Holdings (Demat / CNC){" "}
            <span className="ml-1 text-xs font-normal text-slate-400">
              ({holdings.length})
            </span>
          </h2>
        </div>

        {holdings.length > 0 && (
          <div className="flex flex-wrap gap-4 text-xs text-slate-400">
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
            {holdings.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-6 text-center text-slate-500">
                  No Zerodha stock holdings found.
                </td>
              </tr>
            ) : (
              holdings.map((h) => (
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
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
