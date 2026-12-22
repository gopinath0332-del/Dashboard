import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBar } from "./components/AlertBar";
import { CommandBar, type TabKey } from "./components/CommandBar";
import { HoldingsTable } from "./components/HoldingsTable";
import { OrdersPanel } from "./components/OrdersPanel";
import { AccountCards, MarketQuotes, SegmentTiles } from "./components/Overview";
import { PositionsTable } from "./components/PositionsTable";
import { SystemHealthFooter } from "./components/SystemHealthFooter";
import type { DashboardData } from "./types";
import { buildAlerts, stopNeedsAttention } from "./utils/alerts";
import { formatTime } from "./utils/format";
import { buildTabTitle } from "./utils/title";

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
  const [activeTab, setActiveTab] = useState<TabKey>("DASHBOARD");
  const prevRejectedRef = useRef<number>(0);
  const inFlightRef = useRef(false);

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
    // A slow backend must not pile up requests, or an older reply could overwrite a newer one.
    if (inFlightRef.current) return;
    inFlightRef.current = true;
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
      inFlightRef.current = false;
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
    document.title = buildTabTitle(data);
  }, [data]);

  if (!data) {
    return (
      <div className="grid min-h-screen place-items-center p-4 text-center">
        {error ? (
          <div className="rounded-[20px] bg-card p-6">
            <p className="text-lg font-bold">Cannot reach the dashboard server</p>
            <p className="mt-1 text-soft">{error}</p>
            <button
              type="button"
              onClick={() => void fetchDashboard()}
              className="mt-4 min-h-11 rounded-[14px] bg-ink px-5 font-bold text-page"
            >
              Try again
            </button>
          </div>
        ) : (
          <p className="text-soft">Loading...</p>
        )}
      </div>
    );
  }

  const openPositions = data.positions.filter((p) => p.quantity !== 0);
  const alerts = buildAlerts(data);
  if (error) {
    alerts.unshift({ id: "refresh", text: `Last refresh failed (${error}). Showing data from ${formatTime(data.updated_at)}` });
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-[1760px] flex-col gap-3.5 p-4 md:px-8 md:py-6">
      <CommandBar
        data={data}
        loading={loading}
        activeTab={activeTab}
        refreshInterval={refreshInterval}
        soundEnabled={soundEnabled}
        theme={theme}
        onChangeTab={setActiveTab}
        onRefresh={() => void fetchDashboard()}
        onChangeInterval={setRefreshInterval}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      />
      <AlertBar
        alerts={alerts}
        allClear={!openPositions.some(stopNeedsAttention)}
        onOpenOrders={() => setActiveTab("ORDERS")}
      />

      <main className="flex flex-col gap-3.5">
        {activeTab === "DASHBOARD" && (
          <>
            <MarketQuotes quotes={[...(data.nifty ? [data.nifty] : []), ...(data.commodities ?? [])]} />
            <AccountCards data={data} />
            <PositionsTable positions={openPositions} />
            <SegmentTiles segments={data.segment_breakdown} />
          </>
        )}
        {activeTab === "HOLDINGS" && <HoldingsTable holdings={data.holdings} />}
        {activeTab === "ORDERS" && <OrdersPanel orders={data.orders} />}
      </main>

      <SystemHealthFooter bots={data.bot_health} health={data.system_health} />
    </div>
  );
}

export default App;
