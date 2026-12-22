import { Moon, RefreshCw, Sun, Volume2, VolumeX } from "lucide-react";
import type { DashboardData } from "../types";
import { formatTime } from "../utils/format";

export type TabKey = "DASHBOARD" | "HOLDINGS" | "ORDERS";

const TABS: [TabKey, string][] = [
  ["DASHBOARD", "Dashboard"],
  ["HOLDINGS", "Holdings"],
  ["ORDERS", "Orders"],
];

interface Props {
  data: DashboardData;
  loading: boolean;
  activeTab: TabKey;
  refreshInterval: number;
  soundEnabled: boolean;
  theme: "dark" | "light";
  onChangeTab: (tab: TabKey) => void;
  onRefresh: () => void;
  onChangeInterval: (sec: number) => void;
  onToggleSound: () => void;
  onToggleTheme: () => void;
}

const CONTROL = "h-11 rounded-[14px] bg-card text-ink hover:bg-raised";

export function CommandBar({
  data,
  loading,
  activeTab,
  refreshInterval,
  soundEnabled,
  theme,
  onChangeTab,
  onRefresh,
  onChangeInterval,
  onToggleSound,
  onToggleTheme,
}: Props) {
  const soundLabel = soundEnabled ? "Mute rejection sound" : "Turn on rejection sound";
  const themeLabel = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
  const iconButton = `${CONTROL} grid w-11 place-items-center`;

  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl/[1.2] font-extrabold">Trading</h1>
        <div className="text-sm text-soft">
          {data.mode === "LIVE" ? "Live" : "Sample data"}
          <span className="max-md:hidden">, updated</span> <span className="max-md:block">{formatTime(data.updated_at)}</span>
        </div>
      </div>

      <nav aria-label="Pages" className="flex gap-1 rounded-2xl bg-card p-1 max-md:order-last max-md:w-full">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-current={activeTab === key ? "page" : undefined}
            onClick={() => onChangeTab(key)}
            className={`min-h-11 rounded-xl px-5 max-md:flex-1 max-md:px-1.5 ${
              activeTab === key ? "bg-ink font-bold text-page" : "font-medium text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="flex gap-2">
        <select
          aria-label="Refresh every"
          value={refreshInterval}
          onChange={(e) => onChangeInterval(Number(e.target.value))}
          className={`${CONTROL} px-2 text-[15px]`}
        >
          <option value={0}>Off</option>
          <option value={5}>5 s</option>
          <option value={10}>10 s</option>
          <option value={30}>30 s</option>
        </select>
        <button type="button" onClick={onToggleSound} aria-label={soundLabel} title={soundLabel} className={iconButton}>
          {soundEnabled ? <Volume2 className="size-[19px]" /> : <VolumeX className="size-[19px]" />}
        </button>
        <button type="button" onClick={onToggleTheme} aria-label={themeLabel} title={themeLabel} className={iconButton}>
          {theme === "dark" ? <Sun className="size-[19px]" /> : <Moon className="size-[19px]" />}
        </button>
        <button type="button" onClick={onRefresh} disabled={loading} aria-label="Refresh now" title="Refresh now" className={iconButton}>
          <RefreshCw className={`size-[19px] ${loading ? "motion-safe:animate-spin" : ""}`} />
        </button>
      </div>
    </header>
  );
}
