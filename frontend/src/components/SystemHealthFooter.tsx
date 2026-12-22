import { useState } from "react";
import { Check, Copy, CircleHelp, TriangleAlert } from "lucide-react";
import type { BotHealthItem, SystemHealth } from "../types";

interface Props {
  bots: BotHealthItem[];
  health?: SystemHealth | null;
}

function formatMemory(mb?: number | null): string {
  if (mb == null) return "--";
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function BotStatus({ bot }: { bot: BotHealthItem }) {
  const Icon = bot.status === "Running" ? Check : bot.status === "Stopped" ? TriangleAlert : CircleHelp;
  return (
    <span
      title={`${bot.service}: ${bot.status}`}
      className={`inline-flex items-center gap-1.5 ${bot.status === "Stopped" ? "font-bold text-warn" : "text-ink"}`}
    >
      <Icon className="size-4" aria-hidden />
      {bot.name.replace(/^(Zerodha|Delta)-/, "")}
      {bot.status !== "Running" && ` ${bot.status.toLowerCase()}`}
      {bot.status === "Running" && <span className="sr-only"> running</span>}
    </span>
  );
}

export function SystemHealthFooter({ bots, health }: Props) {
  const [copied, setCopied] = useState(false);
  const tunnelUrl = health?.tunnel_url;

  const handleCopy = async () => {
    if (!tunnelUrl) return;
    try {
      await navigator.clipboard.writeText(tunnelUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors in non-HTTPS contexts
    }
  };

  return (
    <footer className="mt-auto flex flex-wrap items-center justify-between gap-x-7 gap-y-2.5 px-1 pt-1 text-[15px] text-soft">
      {bots.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          <span>Bots</span>
          {bots.map((bot) => (
            <BotStatus key={bot.service} bot={bot} />
          ))}
        </div>
      )}

      {health && (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {health.cpu_temp_c != null && (
            <span className={health.cpu_temp_c >= 65 ? "font-bold text-warn" : ""}>Pi {health.cpu_temp_c.toFixed(1)}°C</span>
          )}
          {health.ram_pct != null && (
            <span>
              RAM {formatMemory(health.ram_used_mb)} of {formatMemory(health.ram_total_mb)}
            </span>
          )}
          {health.load_1m != null && <span>Load {health.load_1m.toFixed(2)}</span>}
          {health.uptime_hours != null && <span>Up {health.uptime_hours.toFixed(1)} h</span>}
        </div>
      )}

      {tunnelUrl && (
        <div className="flex min-w-0 items-center gap-2">
          <a
            href={tunnelUrl}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 text-sm break-all text-ink underline underline-offset-2"
          >
            {tunnelUrl.replace(/^https?:\/\//, "")}
          </a>
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Copy tunnel link"
            title="Copy tunnel link"
            className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-card text-ink hover:bg-raised"
          >
            {copied ? <Check className="size-[19px]" /> : <Copy className="size-[19px]" />}
          </button>
          <span role="status" className="sr-only">
            {copied ? "Copied" : ""}
          </span>
        </div>
      )}
    </footer>
  );
}
