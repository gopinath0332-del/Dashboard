import { useEffect, useMemo, useRef, useState } from "react";
import { ColorType, createChart, type UTCTimestamp } from "lightweight-charts";
import type { PnlPoint } from "../types";
import { formatCurrency } from "../utils/format";

interface Props {
  points: PnlPoint[];
  theme?: "dark" | "light";
}

function isInZerodhaMarketHours(iso: string): boolean {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return false;
  // Shift to IST (+05:30) and inspect UTC fields
  const ist = new Date(ms + 19800 * 1000);
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return mins >= 9 * 60 && mins <= 23 * 60 + 55;
}

export function PnlChart({ points, theme = "dark" }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedExchange, setSelectedExchange] = useState<"Zerodha" | "Delta">("Zerodha");

  const filteredPoints = useMemo(() => {
    if (selectedExchange === "Delta") return points;
    return points.filter((p) => isInZerodhaMarketHours(p.timestamp));
  }, [points, selectedExchange]);

  const { peakPnl, maxDrawdown } = useMemo(() => {
    if (filteredPoints.length === 0) {
      return { peakPnl: 0, maxDrawdown: 0 };
    }
    let runningPeak = -Infinity;
    let maxPeak = -Infinity;
    let maxDd = 0;
    for (const p of filteredPoints) {
      const val = selectedExchange === "Zerodha" ? p.zerodha_pnl : p.delta_pnl;
      if (val > maxPeak) maxPeak = val;
      if (val > runningPeak) runningPeak = val;
      const dd = runningPeak - val;
      if (dd > maxDd) maxDd = dd;
    }
    return {
      peakPnl: maxPeak === -Infinity ? 0 : maxPeak,
      maxDrawdown: maxDd,
    };
  }, [filteredPoints, selectedExchange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || filteredPoints.length === 0) return;

    const isLight = theme === "light";
    const currency = selectedExchange === "Zerodha" ? "INR" : "USD";
    const chart = createChart(el, {
      localization: {
        locale: currency === "INR" ? "en-IN" : "en-US",
        priceFormatter: (price: number) => formatCurrency(price, currency),
      },
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: isLight ? "#475569" : "#94a3b8",
      },
      grid: {
        vertLines: { color: isLight ? "rgba(148, 163, 184, 0.25)" : "rgba(51, 65, 85, 0.35)" },
        horzLines: { color: isLight ? "rgba(148, 163, 184, 0.25)" : "rgba(51, 65, 85, 0.35)" },
      },
      rightPriceScale: {
        borderColor: isLight ? "rgba(148, 163, 184, 0.4)" : "rgba(51, 65, 85, 0.5)",
      },
      timeScale: {
        borderColor: isLight ? "rgba(148, 163, 184, 0.4)" : "rgba(51, 65, 85, 0.5)",
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: 250,
    });

    const series = chart.addBaselineSeries({
      baseValue: { type: "price", price: 0 },
      topLineColor: "#34d399",
      topFillColor1: "rgba(52, 211, 153, 0.32)",
      topFillColor2: "rgba(52, 211, 153, 0.02)",
      bottomLineColor: "#fb7185",
      bottomFillColor1: "rgba(251, 113, 133, 0.02)",
      bottomFillColor2: "rgba(251, 113, 133, 0.32)",
      lineWidth: 2,
    });

    // Lightweight Charts expects ascending unique UNIX timestamps (seconds).
    // Shift by +19800s so time axis displays IST wall-clock time cleanly.
    const seen = new Set<number>();
    const seriesData = filteredPoints
      .map((p) => {
        const unix = Math.floor(new Date(p.timestamp).getTime() / 1000) + 19800;
        return {
          time: unix as UTCTimestamp,
          value: selectedExchange === "Zerodha" ? p.zerodha_pnl : p.delta_pnl,
        };
      })
      .filter((item) => {
        if (Number.isNaN(item.time) || seen.has(item.time)) return false;
        seen.add(item.time);
        return true;
      })
      .sort((a, b) => a.time - b.time);

    series.setData(seriesData);
    chart.timeScale().fitContent();

    const handleResize = () => {
      if (containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
    };
  }, [filteredPoints, selectedExchange, theme]);

  const currency = selectedExchange === "Zerodha" ? "INR" : "USD";

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Intraday MTM PnL Curve</h2>
            <p className="text-xs text-slate-400">
              {selectedExchange === "Zerodha"
                ? "INR (09:00 – 23:55 IST)"
                : "USD (Crypto 24/7)"}
            </p>
          </div>

          {filteredPoints.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                Peak: <strong>{formatCurrency(peakPnl, currency, true)}</strong>
              </span>
              <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300">
                Max DD: <strong>-{formatCurrency(maxDrawdown, currency)}</strong>
              </span>
            </div>
          )}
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

      {filteredPoints.length === 0 ? (
        <div className="flex h-[250px] items-center justify-center text-xs text-slate-500">
          {selectedExchange === "Zerodha"
            ? "Waiting for Zerodha market hours (09:00 – 23:55 IST) PnL snapshots..."
            : "Waiting for 60s PnL snapshots..."}
        </div>
      ) : (
        <div ref={containerRef} className="w-full" />
      )}
    </div>
  );
}
