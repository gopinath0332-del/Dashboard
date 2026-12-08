import { useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import type { DailyPnlItem } from "../types";
import { formatCurrency, pnlColorClass } from "../utils/format";

interface Props {
  items: DailyPnlItem[];
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function formatMonthLabel(year: number, monthIndex: number): string {
  return new Date(Date.UTC(year, monthIndex, 1)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatCompactValue(value: number, currency: "INR" | "USD"): string {
  const abs = Math.abs(value);
  const symbol = currency === "INR" ? "₹" : "$";
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  if (abs >= 100000) return `${sign}${symbol}${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}${symbol}${(abs / 1000).toFixed(1)}k`;
  return `${sign}${symbol}${abs.toFixed(0)}`;
}

export function DailyPnlHistory({ items }: Props) {
  const [selectedExchange, setSelectedExchange] = useState<"Zerodha" | "Delta">("Zerodha");

  const initialMonth = useMemo(() => {
    const latest = items[items.length - 1]?.date;
    if (latest) {
      const [y, m] = latest.split("-").map(Number);
      if (y && m) return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [items]);

  const [viewMonth, setViewMonth] = useState(initialMonth);
  const currency = selectedExchange === "Zerodha" ? "INR" : "USD";

  const byDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const val = selectedExchange === "Zerodha" ? item.zerodha_pnl : item.delta_pnl;
      map.set(item.date, val);
    }
    return map;
  }, [items, selectedExchange]);

  const stats = useMemo(() => {
    if (items.length === 0) {
      return { total: 0, wins: 0, losses: 0, winRate: 0, best: 0, worst: 0 };
    }
    let total = 0;
    let wins = 0;
    let losses = 0;
    let best = -Infinity;
    let worst = Infinity;
    for (const item of items) {
      const val = selectedExchange === "Zerodha" ? item.zerodha_pnl : item.delta_pnl;
      total += val;
      if (val > 0) wins += 1;
      else if (val < 0) losses += 1;
      if (val > best) best = val;
      if (val < worst) worst = val;
    }
    const activeDays = wins + losses;
    const winRate = activeDays > 0 ? (wins / activeDays) * 100 : 0;
    return {
      total,
      wins,
      losses,
      winRate,
      best: best === -Infinity ? 0 : best,
      worst: worst === Infinity ? 0 : worst,
    };
  }, [items, selectedExchange]);

  const maxAbsBar = useMemo(() => {
    let maxVal = 1;
    for (const item of items) {
      const val = Math.abs(selectedExchange === "Zerodha" ? item.zerodha_pnl : item.delta_pnl);
      if (val > maxVal) maxVal = val;
    }
    return maxVal;
  }, [items, selectedExchange]);

  const calendarCells = useMemo(() => {
    const { year, month } = viewMonth;
    const firstDay = new Date(Date.UTC(year, month, 1));
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    // Convert Sunday=0..Saturday=6 to Monday=0..Sunday=6
    const startOffset = (firstDay.getUTCDay() + 6) % 7;

    const cells: { day: number | null; dateStr: string | null; pnl: number | null }[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ day: null, dateStr: null, pnl: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      const dateStr = `${year}-${mm}-${dd}`;
      cells.push({
        day: d,
        dateStr,
        pnl: byDate.has(dateStr) ? (byDate.get(dateStr) ?? null) : null,
      });
    }
    return cells;
  }, [viewMonth, byDate]);

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      {/* Header + Exchange Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center gap-2.5">
          <Calendar className="h-4 w-4 text-emerald-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">Multi-Day PnL History</h2>
            <p className="text-xs text-slate-400">
              {items.length} trading {items.length === 1 ? "day" : "days"} recorded (up to 90 days)
            </p>
          </div>
        </div>

        <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setSelectedExchange("Zerodha")}
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              selectedExchange === "Zerodha"
                ? "bg-slate-800 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Zerodha (₹)
          </button>
          <button
            type="button"
            onClick={() => setSelectedExchange("Delta")}
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              selectedExchange === "Delta"
                ? "bg-slate-800 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Delta ($)
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div className="text-xs text-slate-400">Cumulative Net PnL</div>
          <div className={`mt-1 text-xl font-bold ${pnlColorClass(stats.total)}`}>
            {formatCurrency(stats.total, currency, true)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div className="text-xs text-slate-400">Win Rate</div>
          <div className="mt-1 text-xl font-bold text-white">
            {stats.winRate.toFixed(0)}%{" "}
            <span className="text-xs font-normal text-slate-400">
              ({stats.wins}W / {stats.losses}L)
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div className="text-xs text-slate-400">Best Day</div>
          <div className={`mt-1 text-xl font-bold ${pnlColorClass(stats.best)}`}>
            {formatCurrency(stats.best, currency, true)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div className="text-xs text-slate-400">Worst Day</div>
          <div className={`mt-1 text-xl font-bold ${pnlColorClass(stats.worst)}`}>
            {formatCurrency(stats.worst, currency, true)}
          </div>
        </div>
      </div>

      {/* Daily Bar Chart + Monthly Calendar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Daily Bar Chart */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Daily PnL Bars</h3>
            <span className="text-xs text-slate-400">Last {items.length} days</span>
          </div>

          {items.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-slate-500">
              No daily snapshots recorded yet.
            </div>
          ) : (
            <div className="flex h-56 items-end gap-1.5 overflow-x-auto pb-2 pt-4">
              {items.map((item) => {
                const val = selectedExchange === "Zerodha" ? item.zerodha_pnl : item.delta_pnl;
                const heightPct = Math.max(4, Math.round((Math.abs(val) / maxAbsBar) * 100));
                const positive = val >= 0;
                return (
                  <div
                    key={item.date}
                    title={`${item.date}: ${formatCurrency(val, currency, true)}`}
                    className="group flex min-w-[14px] flex-1 flex-col items-center justify-end gap-1.5"
                    style={{ height: "100%" }}
                  >
                    <div className="flex w-full flex-1 items-end justify-center">
                      <div
                        className={`w-full max-w-[24px] rounded-t-sm transition-opacity group-hover:opacity-80 ${
                          positive ? "bg-emerald-500/85" : "bg-rose-500/85"
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[9px] text-slate-500">
                      {item.date.slice(8, 10)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Monthly Calendar */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">
              {formatMonthLabel(viewMonth.year, viewMonth.month)}
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="rounded-md border border-slate-700 bg-slate-950 p-1 text-slate-300 hover:bg-slate-800"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="rounded-md border border-slate-700 bg-slate-950 p-1 text-slate-300 hover:bg-slate-800"
                aria-label="Next month"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-medium text-slate-500">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.dateStr) {
                return <div key={`empty-${idx}`} className="h-12 rounded-lg bg-slate-950/30" />;
              }
              const hasPnl = cell.pnl !== null;
              const isPos = (cell.pnl ?? 0) > 0;
              const isNeg = (cell.pnl ?? 0) < 0;
              const isToday = cell.dateStr === todayStr;

              return (
                <div
                  key={cell.dateStr}
                  title={
                    hasPnl
                      ? `${cell.dateStr}: ${formatCurrency(cell.pnl ?? 0, currency, true)}`
                      : cell.dateStr
                  }
                  className={`flex h-12 flex-col justify-between rounded-lg border p-1.5 text-left ${
                    isToday ? "ring-1 ring-indigo-400 " : ""
                  }${
                    !hasPnl
                      ? "border-slate-800/70 bg-slate-950/50 text-slate-500"
                      : isPos
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : isNeg
                          ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                          : "border-slate-700 bg-slate-800/50 text-slate-300"
                  }`}
                >
                  <span className="text-[10px] font-medium leading-none">{cell.day}</span>
                  {hasPnl && (
                    <span className="truncate text-[10px] font-semibold leading-none">
                      {formatCompactValue(cell.pnl ?? 0, currency)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
