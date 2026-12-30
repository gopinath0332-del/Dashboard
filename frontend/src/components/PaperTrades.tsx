import type { PaperTradeItem, PaperTrading } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";
import { summarizePaper } from "../utils/paper";
import { STICKY_COL } from "../utils/tableStyles";

const price = (value?: number | null) => (value == null ? "–" : formatCurrency(value, "INR"));

function Summary({ label, trades }: { label: string; trades: PaperTradeItem[] }) {
  const { net, closed, wins } = summarizePaper(trades);
  return (
    <span>
      {label}:{" "}
      <strong className={pnlColorClass(net)}>{formatCurrency(net, "INR", true)}</strong>
      {closed > 0 && ` · ${wins}W / ${closed - wins}L (${Math.round((wins / closed) * 100)}%)`}
    </span>
  );
}

export function PaperTrades({ paper }: { paper?: PaperTrading }) {
  const trades = paper?.trades ?? [];
  const evening = paper?.evening;

  return (
    <div className="rounded-md border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-white">
          Crude Oil Mini Paper Trades{" "}
          <span className="ml-1 text-xs font-normal text-slate-400">simulated, no real money</span>
        </h2>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
          <Summary label="Futures net" trades={trades.filter((t) => t.kind === "FUTURE")} />
          <Summary label="Options net" trades={trades.filter((t) => t.kind === "OPTION")} />
        </div>
        {evening && (
          <p className="mt-1 text-xs text-slate-400">
            Latest evening {evening.date}: <span className="text-slate-200">{evening.status}</span>
            {evening.contract && ` · ${evening.contract}`}
            {evening.range_high != null &&
              ` · Range ${price(evening.range_low)} to ${price(evening.range_high)}`}
            {evening.lots != null &&
              ` · Futures lots ${evening.lots}${evening.lots === 0 ? " (risk limit, no futures trade)" : ""}`}
          </p>
        )}
        {paper?.error && <p className="mt-1 text-xs text-amber-300">{paper.error}</p>}
      </div>

      {trades.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">No paper trades recorded yet.</div>
      ) : (
        // The height cap makes this box scroll vertically too; the sticky header only works inside it.
        <div className="max-h-[75dvh] overflow-auto [scrollbar-color:var(--color-slate-700)_transparent]">
          <table className="w-full whitespace-nowrap text-left text-xs tabular-nums">
            <thead className="sticky top-0 z-20 bg-slate-900 shadow-[0_1px_var(--color-slate-800)]">
              <tr className="border-b border-slate-800 text-slate-400">
                <th scope="col" className={`${STICKY_COL} px-3 py-2.5 font-medium`}>Contract</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Side</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Lots</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Entry</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Exit</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Charges</th>
                <th scope="col" className="bg-slate-800/30 px-3 py-2.5 text-right font-medium">Net P&amp;L</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-200">
              {trades.map((t) => (
                <tr key={t.id} className="hover:bg-slate-800/30">
                  <td className={`${STICKY_COL} px-3 py-2.5 font-medium text-white`}>
                    {t.contract || "Option"}
                    <div className="font-normal text-slate-500">{t.date}</div>
                  </td>
                  <td className="px-3 py-2.5">{t.side ?? "–"}</td>
                  <td className="px-3 py-2.5 text-right">{t.lots || "–"}</td>
                  <td className="px-3 py-2.5 text-right">{price(t.entry_price)}</td>
                  <td className="px-3 py-2.5 text-right">{price(t.exit_price)}</td>
                  <td className="px-3 py-2.5 text-right">{price(t.charges)}</td>
                  <td className={`bg-slate-800/30 px-3 py-2.5 text-right ${pnlColorClass(t.net_pnl ?? 0)}`}>
                    {t.net_pnl != null
                      ? formatCurrency(t.net_pnl, "INR", true)
                      : t.status === "OPEN"
                        ? "Open"
                        : "Not counted"}
                  </td>
                  <td className="px-3 py-2.5 text-slate-400">{t.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
