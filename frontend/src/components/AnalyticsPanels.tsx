import type { MarginSummary, SegmentPnlItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";

interface Props {
  segments: SegmentPnlItem[];
  margins: MarginSummary[];
}

export function AnalyticsPanels({ segments, margins }: Props) {
  const maxAbsInr = Math.max(
    1,
    ...segments.filter((s) => s.currency === "INR").map((s) => Math.abs(s.pnl))
  );

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {/* Segment Breakdown */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h2 className="text-sm font-semibold text-white">Segment Breakdown</h2>
        <div className="mt-3 space-y-2.5">
          {segments.map((seg) => {
            const widthPct =
              seg.currency === "INR"
                ? Math.min(100, Math.round((Math.abs(seg.pnl) / maxAbsInr) * 100))
                : seg.pnl === 0
                  ? 0
                  : 65;
            return (
              <div key={seg.segment} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300">
                    {seg.segment}{" "}
                    <span className="text-slate-500">({seg.position_count})</span>
                  </span>
                  <span className={`font-semibold ${pnlColorClass(seg.pnl)}`}>
                    {formatCurrency(seg.pnl, seg.currency, true)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      seg.pnl >= 0 ? "bg-emerald-500" : "bg-rose-500"
                    }`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Margin Utilization */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h2 className="text-sm font-semibold text-white">Margin Utilization</h2>
        <div className="mt-3 space-y-3">
          {margins.length === 0 ? (
            <p className="text-xs text-slate-500">No margin data available.</p>
          ) : (
            margins.map((m) => (
              <div key={m.exchange} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">{m.exchange}</span>
                  <span className="text-slate-400">
                    {m.utilization_pct.toFixed(1)}% used
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      m.utilization_pct > 85
                        ? "bg-rose-500"
                        : m.utilization_pct > 65
                          ? "bg-amber-400"
                          : "bg-sky-400"
                    }`}
                    style={{ width: `${Math.min(100, m.utilization_pct)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Used: {formatCurrency(m.used, m.currency)}</span>
                  <span>Avail: {formatCurrency(m.available, m.currency)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
