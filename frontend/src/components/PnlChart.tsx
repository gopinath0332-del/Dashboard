import { useEffect, useRef, useState } from "react";
import { ColorType, createChart, type UTCTimestamp } from "lightweight-charts";
import type { PnlPoint } from "../types";

interface Props {
  points: PnlPoint[];
}

export function PnlChart({ points }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedExchange, setSelectedExchange] = useState<"Zerodha" | "Delta">("Zerodha");

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#94a3b8",
      },
      grid: {
        vertLines: { color: "rgba(51, 65, 85, 0.35)" },
        horzLines: { color: "rgba(51, 65, 85, 0.35)" },
      },
      rightPriceScale: {
        borderColor: "rgba(51, 65, 85, 0.5)",
      },
      timeScale: {
        borderColor: "rgba(51, 65, 85, 0.5)",
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: 220,
    });

    const latestVal =
      points.length > 0
        ? selectedExchange === "Zerodha"
          ? points[points.length - 1].zerodha_pnl
          : points[points.length - 1].delta_pnl
        : 0;
    const positive = latestVal >= 0;

    const series = chart.addAreaSeries({
      lineColor: positive ? "#34d399" : "#fb7185",
      topColor: positive ? "rgba(52, 211, 153, 0.32)" : "rgba(251, 113, 133, 0.32)",
      bottomColor: "rgba(15, 23, 42, 0.0)",
      lineWidth: 2,
    });

    // Lightweight Charts expects ascending unique UNIX timestamps (seconds).
    // Shift by +19800s so time axis displays IST wall-clock time cleanly.
    const seen = new Set<number>();
    const seriesData = points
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
  }, [points, selectedExchange]);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-white">Intraday MTM PnL Curve</h2>
          <p className="text-xs text-slate-400">
            {selectedExchange === "Zerodha"
              ? "INR (09:00 – 23:55 IST)"
              : "USD (Crypto 24/7)"}
          </p>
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

      {points.length === 0 ? (
        <div className="flex h-[220px] items-center justify-center text-xs text-slate-500">
          Waiting for 60s PnL snapshots...
        </div>
      ) : (
        <div ref={containerRef} className="w-full" />
      )}
    </div>
  );
}
