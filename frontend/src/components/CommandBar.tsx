import { RefreshCw, ShieldAlert, ShieldCheck, Volume2, VolumeX } from "lucide-react";
import type { DashboardData } from "../types";
import { formatCurrency, formatTime, pnlColorClass } from "../utils/format";

interface Props {
  data: DashboardData;
  loading: boolean;
  refreshInterval: number;
  soundEnabled: boolean;
  onRefresh: () => void;
  onChangeInterval: (sec: number) => void;
  onToggleSound: () => void;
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

export function CommandBar({
  data,
  loading,
  refreshInterval,
  soundEnabled,
  onRefresh,
  onChangeInterval,
  onToggleSound,
}: Props) {
  return (
    <header className="space-y-3">
      {/* Top Status & Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-bold tracking-tight text-white">
            Trading Command Center
          </h1>
          <span
            className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
              data.mode === "LIVE"
                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                : "border-amber-500/30 bg-amber-500/15 text-amber-300"
            }`}
          >
            {data.mode}
          </span>

          {/* Exchange Auth Status Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {data.auth_statuses.map((auth) => {
              const ok = auth.status === "Authenticated" || auth.status === "Mock";
              return (
                <div
                  key={auth.exchange}
                  title={auth.detail}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${authBadgeClass(
                    auth.status
                  )}`}
                >
                  {ok ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                  <span>
                    {auth.exchange}: {auth.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">
            Updated: <strong className="text-slate-200">{formatTime(data.updated_at)}</strong>
          </span>

          <select
            aria-label="Auto refresh interval"
            value={refreshInterval}
            onChange={(e) => onChangeInterval(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value={0}>Auto: Off</option>
            <option value={5}>Auto: 5s</option>
            <option value={10}>Auto: 10s</option>
            <option value={30}>Auto: 30s</option>
          </select>

          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? "Mute rejection alerts" : "Enable rejection sound alerts"}
            className={`rounded-lg border p-1.5 transition ${
              soundEnabled
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-slate-700 bg-slate-800 text-slate-400 hover:text-slate-200"
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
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

      {/* Net Day PnL Cards + Bot Health */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Zerodha PnL */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Zerodha Net Day PnL (INR)
            </span>
            <span className="text-xs text-slate-500">MCX · Options · Stocks</span>
          </div>
          <div className={`mt-1 text-3xl font-bold ${pnlColorClass(data.zerodha_pnl.total)}`}>
            {formatCurrency(data.zerodha_pnl.total, "INR", true)}
          </div>
          <div className="mt-2 flex gap-4 text-xs text-slate-400">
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

        {/* Delta PnL */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Delta Exchange Net PnL (USD)
            </span>
            <span className="text-xs text-slate-500">Crypto Futures</span>
          </div>
          <div className={`mt-1 text-3xl font-bold ${pnlColorClass(data.delta_pnl.total)}`}>
            {formatCurrency(data.delta_pnl.total, "USD", true)}
          </div>
          <div className="mt-2 flex gap-4 text-xs text-slate-400">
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

        {/* 4 Bot Health Pills */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Pi Trading Bots Status
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {data.bot_health.map((bot) => (
              <div
                key={bot.service}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
              >
                <span className="truncate font-medium text-slate-200">{bot.name}</span>
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className={`h-2 w-2 rounded-full ${botDotClass(bot.status)}`} />
                  {bot.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}
