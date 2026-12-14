import { Moon, RefreshCw, ShieldAlert, Sun, Volume2, VolumeX } from "lucide-react";
import type { DashboardData, ExchangePnlSummary, IndexQuote, MarginSummary } from "../types";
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

function authTextClass(status: string): string {
  if (status === "Authenticated" || status === "Mock") return "text-slate-300";
  return "text-rose-400";
}

function botDotClass(status: string): string {
  if (status === "Running") return "bg-emerald-400";
  if (status === "Stopped") return "bg-rose-500";
  return "bg-slate-500";
}

function formatIndexNumber(value: number): string {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function QuoteTile({ quote }: { quote: IndexQuote }) {
  const sign = quote.change > 0 ? "+" : "";
  const range = quote.high - quote.low;
  const rangePct = range > 0 ? Math.min(100, Math.max(0, ((quote.ltp - quote.low) / range) * 100)) : 50;
  const details = `Open ${formatIndexNumber(quote.open)} · Prev Close ${formatIndexNumber(quote.prev_close)}`;

  return (
    <div className="min-w-0 px-4 py-3" title={details}>
      <div className="truncate text-xs text-slate-400">{quote.symbol}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-xl font-semibold text-white">{formatIndexNumber(quote.ltp)}</span>
        <span className={`text-xs font-medium ${pnlColorClass(quote.change)}`}>
          {sign}
          {formatIndexNumber(quote.change)} ({sign}
          {quote.change_pct.toFixed(2)}%)
        </span>
      </div>

      {range > 0 && (
        <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
          <span>
            <span className="sr-only">Day low </span>
            {formatIndexNumber(quote.low)}
          </span>
          {/* Marker = where the price sits between today's low and high. */}
          <div className="relative h-1 flex-1 rounded-full bg-slate-800" aria-hidden>
            <div
              className="absolute top-1/2 h-2.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-300"
              style={{ left: `${rangePct}%` }}
            />
          </div>
          <span>
            <span className="sr-only">Day high </span>
            {formatIndexNumber(quote.high)}
          </span>
        </div>
      )}
      <span className="sr-only">{details}</span>
    </div>
  );
}

function QuoteStrip({ quotes }: { quotes: IndexQuote[] }) {
  if (!quotes.length) return null;
  return (
    <div className="grid grid-cols-1 divide-y divide-slate-800 rounded-md border border-slate-800 md:grid-cols-3 md:divide-x md:divide-y-0">
      {quotes.map((q) => (
        <QuoteTile key={q.symbol} quote={q} />
      ))}
    </div>
  );
}

function MarginLine({ margin }: { margin?: MarginSummary }) {
  if (!margin) return null;
  return (
    <div className="mt-4 space-y-1.5">
      <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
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
      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-slate-500">
        <span>
          Margin used <span className="text-slate-200">{formatCurrency(margin.used, margin.currency)}</span> ({margin.utilization_pct.toFixed(0)}%)
        </span>
        <span>
          Available <span className="text-slate-200">{formatCurrency(margin.available, margin.currency)}</span>
        </span>
      </div>
    </div>
  );
}

function PnlCard({ title, pnl, margin }: { title: string; pnl: ExchangePnlSummary; margin?: MarginSummary }) {
  return (
    <section className="rounded-md border border-slate-800 bg-slate-900/70 p-4">
      <h2 className="text-xs font-medium text-slate-400">{title}</h2>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className={`text-3xl font-bold ${pnlColorClass(pnl.total)}`}>
          {formatCurrency(pnl.total, pnl.currency, true)}
        </div>
        <dl className="flex gap-6 text-xs">
          {([["Realized", pnl.realized], ["Unrealized", pnl.unrealized]] as const).map(([label, value]) => (
            <div key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className={`text-sm font-medium ${pnlColorClass(value)}`}>{formatCurrency(value, pnl.currency, true)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <MarginLine margin={margin} />
    </section>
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
          <h1 className="text-base font-semibold text-white">Trading Dashboard</h1>
          <span className={`font-semibold ${data.mode === "LIVE" ? "text-emerald-400" : "text-amber-400"}`}>
            {data.mode}
          </span>

          {data.auth_statuses.map((auth) => {
            const ok = auth.status === "Authenticated" || auth.status === "Mock";
            return (
              <span key={auth.exchange} title={auth.detail} className={`flex items-center gap-1 ${authTextClass(auth.status)}`}>
                {!ok && <ShieldAlert className="h-3.5 w-3.5" aria-hidden />}
                {auth.exchange}
                {!ok && `: ${auth.status}`}
              </span>
            );
          })}

          <span className="flex flex-wrap items-center gap-3 border-l border-slate-800 pl-4">
            {data.bot_health.map((bot) => (
              <span key={bot.service} title={`${bot.service}: ${bot.status}`} className="flex items-center gap-1.5">
                <span className={`h-1.5 w-1.5 rounded-full ${botDotClass(bot.status)}`} aria-hidden />
                <span className={bot.status === "Running" ? "" : "text-rose-400"}>
                  {bot.name.replace("Zerodha-", "").replace("Delta-", "")}
                  {bot.status !== "Running" && ` · ${bot.status}`}
                </span>
              </span>
            ))}
          </span>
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

      {/* PnL first: it is what the page is for. Market quotes are context, below. */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <PnlCard title="Zerodha · Day PnL" pnl={data.zerodha_pnl} margin={zerodhaMargin} />
        <PnlCard title="Delta Exchange · Net PnL" pnl={data.delta_pnl} margin={deltaMargin} />
      </div>

      <QuoteStrip quotes={[...(data.nifty ? [data.nifty] : []), ...(data.commodities ?? [])]} />
    </header>
  );
}
