import type { DashboardData, ExchangePnlSummary, IndexQuote, SegmentPnlItem } from "../types";
import { formatMoney, formatPct, pnlColorClass } from "../utils/format";
import { readableSymbol } from "../utils/symbol";
import { isAvailable } from "../utils/title";
import { Card, Pnl } from "./ui";

const QUOTE_NAMES: Record<string, string> = { "NIFTY 50": "Nifty", CRUDEOIL: "Crude", CRUDEOILM: "Crude", GOLDPETAL: "Gold" };

const whole = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 0 });
const exact = (value: number) => value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function QuoteTile({ quote }: { quote: IndexQuote }) {
  const { name } = readableSymbol(quote.symbol, "Zerodha");
  const range = quote.high - quote.low;
  const position = range > 0 ? Math.min(100, Math.max(0, ((quote.ltp - quote.low) / range) * 100)) : 50;
  const details = `${quote.symbol}: ${exact(quote.ltp)}, change ${exact(quote.change)}, open ${exact(quote.open)}, previous close ${exact(quote.prev_close)}`;
  return (
    <div className="min-w-0 rounded-[20px] bg-card px-5 py-3.5" title={details}>
      <div className="flex items-baseline gap-2.5">
        <span className="truncate text-soft">{QUOTE_NAMES[name] ?? name}</span>
        <span className="text-xl font-bold">{whole(quote.ltp)}</span>
        <span className={`ml-auto font-bold ${pnlColorClass(quote.change)}`}>{formatPct(quote.change_pct)}</span>
      </div>
      {range > 0 && (
        <div className="mt-1.5 flex items-center gap-2.5 text-sm text-soft">
          <span>
            <span className="sr-only">Day low </span>
            {whole(quote.low)}
          </span>
          {/* Marker = where the price sits between today's low and high. */}
          <span className="relative h-1 flex-1 rounded-full bg-raised" aria-hidden>
            <span
              className="absolute -top-1 h-3 w-1 -translate-x-1/2 rounded-full bg-ink"
              style={{ left: `${position}%` }}
            />
          </span>
          <span>
            <span className="sr-only">Day high </span>
            {whole(quote.high)}
          </span>
        </div>
      )}
    </div>
  );
}

export function MarketQuotes({ quotes }: { quotes: IndexQuote[] }) {
  if (quotes.length === 0) return null;
  return (
    <div className="grid gap-3.5 max-md:order-last md:auto-cols-fr md:grid-flow-col">
      {quotes.map((q) => (
        <QuoteTile key={q.symbol} quote={q} />
      ))}
    </div>
  );
}

function Figure({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <div className="text-sm">{label}</div>
      <div className="font-bold md:text-lg">{children}</div>
    </div>
  );
}

function AccountCard({ data, exchange, pnl }: { data: DashboardData; exchange: "Zerodha" | "Delta"; pnl: ExchangePnlSummary }) {
  const margin = data.margins.find((m) => m.exchange === exchange);
  const auth = data.auth_statuses.find((a) => a.exchange === exchange);
  const money = (value: number, sign = true) => formatMoney(value, pnl.currency, sign);
  const headline = money(pnl.unrealized);

  if (!isAvailable(data, exchange)) {
    // The backend sends zeros here; showing them would look like a flat day.
    return (
      <Card>
        <h2 className="text-lg font-semibold">{exchange}</h2>
        <p className="mt-1 text-2xl font-bold text-warn">{auth?.status ?? "Not connected"}</p>
        <p className="mt-1 text-soft">No figures until the connection is back.</p>
      </Card>
    );
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold">
        {exchange} <span className="font-normal">open PnL</span>
      </h2>
      <Pnl
        value={pnl.unrealized}
        className={`text-[44px]/[1.2] font-extrabold tracking-[-0.02em] min-[1102px]:text-[68px]/[1.15] ${
          headline.length > 9 ? "max-md:text-[36px]" : "max-md:text-[52px]"
        }`}
      >
        {headline}
      </Pnl>
      <div className="mt-3 mb-4 flex flex-wrap justify-between gap-x-[18px] gap-y-2.5">
        <Figure label="Realized">{money(pnl.realized)}</Figure>
        <Figure label="Total">{money(pnl.total)}</Figure>
        {exchange === "Zerodha" && pnl.day != null && <Figure label="Since close">{money(pnl.day)}</Figure>}
      </div>
      {margin && (
        <>
          <div className="flex flex-wrap justify-between gap-x-3.5 text-[15px]">
            <span>
              Margin used <b>{money(margin.used, false)}</b> ({margin.utilization_pct.toFixed(0)}%)
            </span>
            <span>
              <b>{money(margin.available, false)}</b> available
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-raised" aria-hidden>
            <div
              className={`h-full rounded-full ${margin.utilization_pct > 85 ? "bg-alert" : "bg-fill"}`}
              style={{ width: `${Math.min(100, Math.max(0, margin.utilization_pct))}%` }}
            />
          </div>
        </>
      )}
    </Card>
  );
}

export function AccountCards({ data }: { data: DashboardData }) {
  return (
    <div className="grid gap-3.5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <AccountCard data={data} exchange="Zerodha" pnl={data.zerodha_pnl} />
      <AccountCard data={data} exchange="Delta" pnl={data.delta_pnl} />
    </div>
  );
}

export function SegmentTiles({ segments }: { segments: SegmentPnlItem[] }) {
  if (segments.length === 0) return null;
  return (
    <section>
      <h2 className="mt-2 mb-3.5 text-[19px] font-bold">Total PnL by segment</h2>
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
        {segments.map((s) => (
          <div key={s.segment} className="min-w-0 rounded-[20px] bg-card px-4 py-4 md:px-5">
            <div className="flex flex-wrap justify-between gap-x-2">
              <b>{s.segment === "MCX" ? "MCX" : s.segment[0] + s.segment.slice(1).toLowerCase()}</b>
              <span className="text-[15px] text-soft">{s.position_count} open</span>
            </div>
            <Pnl value={s.pnl} className="text-lg/[1.5] font-extrabold min-[1102px]:text-[26px]/[1.4]">
              {formatMoney(s.pnl, s.currency, true)}
            </Pnl>
          </div>
        ))}
      </div>
    </section>
  );
}
