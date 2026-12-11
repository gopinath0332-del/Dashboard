import { useCallback, useEffect, useRef, useState } from "react";
import { AnalyticsPanels } from "./components/AnalyticsPanels";
import { CommandBar } from "./components/CommandBar";
import { DailyPnlHistory } from "./components/DailyPnlHistory";
import { HoldingsTable } from "./components/HoldingsTable";
import { OrdersPanel } from "./components/OrdersPanel";
import { PnlChart } from "./components/PnlChart";
import { PositionsTable } from "./components/PositionsTable";
import { SystemHealthFooter } from "./components/SystemHealthFooter";
import type { DashboardData } from "./types";
import { formatCurrency } from "./utils/format";

type TabKey = "POSITIONS" | "HOLDINGS" | "ORDERS" | "ANALYTICS" | "HISTORY";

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
    // Ignore audio errors before user interaction
  }
}

export function App() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshInterval, setRefreshInterval] = useState<number>(10);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("dashboard-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [activeTab, setActiveTab] = useState<TabKey>("POSITIONS");
  const prevRejectedRef = useRef<number>(0);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("light", theme === "light");
    root.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("dashboard-theme", theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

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

  useEffect(() => {
    if (!data) return;
    const zPnl = formatCurrency(data.zerodha_pnl.total, "INR", true);
    const niftyPart = data.nifty
      ? ` | NIFTY ${data.nifty.ltp.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`
      : "";
    document.title = `${zPnl}${niftyPart} · Trading Dashboard`;
  }, [data]);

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
          <p className="text-sm text-slate-400">Loading Trading Dashboard...</p>
        )}
      </div>
    );
  }

  const rejectedCount = data.orders.filter((o) => o.is_rejected).length;
  const openPositions = data.positions.filter((p) => p.quantity !== 0);

  const tabs: { key: TabKey; label: string; badge?: number; alert?: boolean }[] = [
    { key: "POSITIONS", label: "Open Positions", badge: openPositions.length },
    { key: "HOLDINGS", label: "Stock Holdings", badge: data.holdings.length },
    {
      key: "ORDERS",
      label: "Orders",
      badge: rejectedCount > 0 ? rejectedCount : data.orders.length,
      alert: rejectedCount > 0,
    },
    { key: "ANALYTICS", label: "PnL Chart & Breakdown" },
    {
      key: "HISTORY",
      label: "Daily History",
      badge: data.daily_pnl_history?.length ?? 0,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 p-3 text-slate-100 md:p-4">
      <div className="w-full space-y-4">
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
          theme={theme}
          onRefresh={() => void fetchDashboard()}
          onChangeInterval={setRefreshInterval}
          onToggleSound={() => setSoundEnabled((v) => !v)}
          onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        />

        {/* Clean Tab Navigation */}
        <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-2">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                }`}
              >
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      tab.alert
                        ? "bg-rose-500 text-white"
                        : active
                          ? "bg-emerald-800 text-emerald-100"
                          : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Active View */}
        {activeTab === "POSITIONS" && (
          <PositionsTable positions={openPositions} orders={data.orders} />
        )}
        {activeTab === "HOLDINGS" && <HoldingsTable holdings={data.holdings} />}
        {activeTab === "ORDERS" && <OrdersPanel orders={data.orders} />}
        {activeTab === "ANALYTICS" && (
          <div className="space-y-4">
            <PnlChart points={data.pnl_history} theme={theme} />
            <AnalyticsPanels
              segments={data.segment_breakdown}
              margins={data.margins}
              holdings={data.holdings}
            />
          </div>
        )}
        {activeTab === "HISTORY" && (
          <DailyPnlHistory items={data.daily_pnl_history ?? []} />
        )}

        <SystemHealthFooter health={data.system_health} />
      </div>
    </div>
  );
}

export default App;
