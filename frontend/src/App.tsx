import { useCallback, useEffect, useRef, useState } from "react";
import { AnalyticsPanels } from "./components/AnalyticsPanels";
import { CommandBar } from "./components/CommandBar";
import { HoldingsTable } from "./components/HoldingsTable";
import { OrdersPanel } from "./components/OrdersPanel";
import { PnlChart } from "./components/PnlChart";
import { PositionsTable } from "./components/PositionsTable";
import type { DashboardData } from "./types";

function playBeep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 660;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignore audio errors if browser blocks autoplay before interaction
  }
}

export function App() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshInterval, setRefreshInterval] = useState<number>(10);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const prevRejectedRef = useRef<number>(0);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard");
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json: DashboardData = await res.json();
      const rejectedNow = json.orders.filter((o) => o.is_rejected).length;
      if (soundEnabled && rejectedNow > prevRejectedRef.current) {
        playBeep();
      }
      prevRejectedRef.current = rejectedNow;
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [soundEnabled]);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    if (refreshInterval <= 0) return;
    const timer = window.setInterval(() => {
      void fetchDashboard();
    }, refreshInterval * 1000);
    return () => window.clearInterval(timer);
  }, [refreshInterval, fetchDashboard]);

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        {error ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-6 text-center">
            <p className="text-sm font-semibold text-rose-300">Backend Unreachable: {error}</p>
            <button
              type="button"
              onClick={() => void fetchDashboard()}
              className="mt-3 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Retry
            </button>
          </div>
        ) : (
          <p className="text-sm text-slate-400">Loading Trading Command Center...</p>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 p-3 text-slate-100 md:p-5">
      <div className="mx-auto max-w-[1600px] space-y-4">
        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs text-rose-200">
            Last refresh failed ({error}) — showing cached snapshot.
          </div>
        )}

        <CommandBar
          data={data}
          loading={loading}
          refreshInterval={refreshInterval}
          soundEnabled={soundEnabled}
          onRefresh={() => void fetchDashboard()}
          onChangeInterval={setRefreshInterval}
          onToggleSound={() => setSoundEnabled((v) => !v)}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <PnlChart points={data.pnl_history} />
          </div>
          <div className="lg:col-span-4">
            <AnalyticsPanels segments={data.segment_breakdown} margins={data.margins} />
          </div>
        </div>

        <PositionsTable positions={data.positions} />
        <HoldingsTable holdings={data.holdings} />
        <OrdersPanel orders={data.orders} />
      </div>
    </div>
  );
}

export default App;
