import { Moon, RefreshCw, ShieldAlert, ShieldCheck, Sun, TrendingDown, TrendingUp, Volume2, VolumeX } from "lucide-react";
import type { DashboardData, IndexQuote, MarginSummary } from "../types";
import { formatCurrency, formatTime, pnlColorClass } from "../utils/format";

interface Props {
  data: DashboardData;
  loading: boolean;
  refreshInterval: number;
  soundEnabled: boolean;
  theme: "dark" | "light";
  onRefresh: () => void;
  onChangeInterval: (sec: number) => void;
  onToggleSound: () => void;
  onToggleTheme: () => void;
}

function authBadgeClass(status: string): string {
  if (status === "Authenticated") return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  if (status === "Mock") return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  return "bg-rose-500/15 text-rose-300 border-rose-500/40";
}

function botDotClass(status: string): string {
  if (status === "Running") return "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]";
  if (status === "Stopped") return "bg-rose-500";
  return "bg-slate-500";
}

function formatIndexNumber(value: number): string {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function NiftyBanner({ nifty }: { nifty?: IndexQuote | null }) {
  if (!nifty) return null;

  const isUp = nifty.change > 0;
  const isDown = nifty.change < 0;
  const sign = isUp ? "+" : "";
  const range = nifty.high - nifty.low;
  const rangePct = range > 0 ? Math.min(100, Math.max(0, ((nifty.ltp - nifty.low) / range) * 100)) : 50;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-md border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-bold tracking-wider text-indigo-300">
          {nifty.symbol}
        </span>
        <span className="text-2xl font-bold tracking-tight text-white">
          {formatIndexNumber(nifty.ltp)}
        </span>
        <span
          className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${
            isUp
              ? "bg-emerald-500/15 text-emerald-400"
              : isDown
                ? "bg-rose-500/15 text-rose-400"
                : "bg-slate-800 text-slate-300"
          }`}
        >
          {isUp ? (
            <TrendingUp className="h-3.5 w-3.5" />
          ) : isDown ? (
            <TrendingDown className="h-3.5 w-3.5" />
          ) : null}
          <span>
            {sign}
            {formatIndexNumber(nifty.change)} ({sign}
            {nifty.change_pct.toFixed(2)}%)
          </span>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-5 text-xs text-slate-400">
        <div>
          <span className="text-slate-500">Open </span>
          <strong className="text-slate-200">{formatIndexNumber(nifty.open)}</strong>
        </div>
        <div>
          <span className="text-slate-500">High </span>
          <strong className="text-emerald-400">{formatIndexNumber(nifty.high)}</strong>
        </div>
        <div>
          <span className="text-slate-500">Low </span>
          <strong className="text-rose-400">{formatIndexNumber(nifty.low)}</strong>
        </div>
        <div>
          <span className="text-slate-500">Prev Close </span>
          <strong className="text-slate-200">{formatIndexNumber(nifty.prev_close)}</strong>
        </div>

        {range > 0 && (
          <div className="hidden items-center gap-2 sm:flex" title={`Day Range: ${formatIndexNumber(nifty.low)} – ${formatIndexNumber(nifty.high)}`}>
            <span className="text-[11px] text-slate-500">Range</span>
            <div className="relative h-1.5 w-24 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full ${isDown ? "bg-rose-400" : "bg-emerald-400"}`}
                style={{ width: `${rangePct}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MarginLine({ margin }: { margin?: MarginSummary }) {
  if (!margin) return null;
  return (
    <div className="mt-3 space-y-1.5 border-t border-slate-800/80 pt-3">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>
          Margin Used: <strong className="text-slate-200">{formatCurrency(margin.used, margin.currency)}</strong>
        </span>
        <span>
          Avail: <strong className="text-slate-200">{formatCurrency(margin.available, margin.currency)}</strong>{" "}
          <span className="text-slate-500">({margin.utilization_pct.toFixed(0)}%)</span>
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full ${
            margin.utilization_pct > 85
              ? "bg-rose-500"
              : margin.utilization_pct > 65
                ? "bg-amber-400"
                : "bg-sky-400"
          }`}
          style={{ width: `${Math.min(100, margin.utilization_pct)}%` }}
        />
      </div>
    </div>
  );
}

export function CommandBar({
  data,
  loading,
  refreshInterval,
  soundEnabled,
  theme,
  onRefresh,
  onChangeInterval,
  onToggleSound,
  onToggleTheme,
}: Props) {
  const zerodhaMargin = data.margins.find((m) => m.exchange === "Zerodha");
  const deltaMargin = data.margins.find((m) => m.exchange === "Delta");

  return (
    <header className="space-y-3">
      {/* Compact Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-base font-bold tracking-tight text-white">
            Trading Dashboard
          </h1>
          <span
            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
              data.mode === "LIVE"
                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                : "border-amber-500/30 bg-amber-500/15 text-amber-300"
            }`}
          >
            {data.mode}
          </span>

          {data.auth_statuses.map((auth) => {
            const ok = auth.status === "Authenticated" || auth.status === "Mock";
            return (
              <div
                key={auth.exchange}
                title={auth.detail}
                className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${authBadgeClass(
                  auth.status
                )}`}
              >
                {ok ? <ShieldCheck className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                <span>
                  {auth.exchange}: {auth.status}
                </span>
              </div>
            );
          })}

          {/* Bot Status Pills (always visible on all screen sizes) */}
          <div className="flex flex-wrap items-center gap-1.5 border-l border-slate-800 pl-2.5">
            {data.bot_health.map((bot) => (
              <span
                key={bot.service}
                title={`${bot.service}: ${bot.status}`}
                className="flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-950/70 px-2 py-0.5 text-[11px] text-slate-300"
              >
                <span className={`h-2 w-2 rounded-full ${botDotClass(bot.status)}`} />
                <span>{bot.name.replace("Zerodha-", "").replace("Delta-", "")}</span>
                <span className="text-[10px] text-slate-500">· {bot.status}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">
            {formatTime(data.updated_at)}
          </span>

          <select
            aria-label="Auto refresh interval"
            value={refreshInterval}
            onChange={(e) => onChangeInterval(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value={0}>Auto: Off</option>
            <option value={5}>5s</option>
            <option value={10}>10s</option>
            <option value={30}>30s</option>
          </select>

          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 transition hover:text-white"
          >
            {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? "Mute rejection alerts" : "Enable rejection alerts"}
            className={`rounded-lg border p-1.5 transition ${
              soundEnabled
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-slate-700 bg-slate-800 text-slate-400 hover:text-slate-200"
            }`}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* NIFTY 50 Index Strip */}
      <NiftyBanner nifty={data.nifty} />

      {/* 2 Clear Exchange Summary Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* Zerodha */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Zerodha · Day PnL (INR)
            </span>
            <span className="text-xs text-slate-500">MCX · Options · Stocks</span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
            <div className={`text-3xl font-bold ${pnlColorClass(data.zerodha_pnl.total)}`}>
              {formatCurrency(data.zerodha_pnl.total, "INR", true)}
            </div>
            <div className="flex gap-3 text-xs text-slate-400">
              <span>
                Realized:{" "}
                <strong className={pnlColorClass(data.zerodha_pnl.realized)}>
                  {formatCurrency(data.zerodha_pnl.realized, "INR", true)}
                </strong>
              </span>
              <span>
                Unrealized:{" "}
                <strong className={pnlColorClass(data.zerodha_pnl.unrealized)}>
                  {formatCurrency(data.zerodha_pnl.unrealized, "INR", true)}
                </strong>
              </span>
            </div>
          </div>
          <MarginLine margin={zerodhaMargin} />
        </div>

        {/* Delta */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Delta Exchange · Net PnL (USD)
            </span>
            <span className="text-xs text-slate-500">Crypto Futures</span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
            <div className={`text-3xl font-bold ${pnlColorClass(data.delta_pnl.total)}`}>
              {formatCurrency(data.delta_pnl.total, "USD", true)}
            </div>
            <div className="flex gap-3 text-xs text-slate-400">
              <span>
                Realized:{" "}
                <strong className={pnlColorClass(data.delta_pnl.realized)}>
                  {formatCurrency(data.delta_pnl.realized, "USD", true)}
                </strong>
              </span>
              <span>
                Unrealized:{" "}
                <strong className={pnlColorClass(data.delta_pnl.unrealized)}>
                  {formatCurrency(data.delta_pnl.unrealized, "USD", true)}
                </strong>
              </span>
            </div>
          </div>
          <MarginLine margin={deltaMargin} />
        </div>
      </div>
    </header>
  );
}
