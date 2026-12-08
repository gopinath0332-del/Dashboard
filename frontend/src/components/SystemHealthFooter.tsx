import { useState } from "react";
import { Check, Copy, Cpu, ExternalLink, Globe, HardDrive, Thermometer } from "lucide-react";
import type { SystemHealth } from "../types";

interface Props {
  health?: SystemHealth | null;
}

function formatMemory(mb?: number | null): string {
  if (mb === null || mb === undefined) return "--";
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

function tempColorClass(temp?: number | null): string {
  if (temp === null || temp === undefined) return "text-slate-400";
  if (temp >= 78) return "text-rose-400";
  if (temp >= 65) return "text-amber-400";
  return "text-emerald-400";
}

export function SystemHealthFooter({ health }: Props) {
  const [copied, setCopied] = useState(false);

  if (!health) return null;

  const hasMetrics =
    health.cpu_temp_c !== null && health.cpu_temp_c !== undefined ||
    health.ram_pct !== null && health.ram_pct !== undefined ||
    Boolean(health.tunnel_url);

  if (!hasMetrics) return null;

  const handleCopy = async () => {
    if (!health.tunnel_url) return;
    try {
      await navigator.clipboard.writeText(health.tunnel_url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors in non-HTTPS contexts
    }
  };

  return (
    <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-900/50 px-4 py-2 text-xs text-slate-400">
      <div className="flex flex-wrap items-center gap-4">
        <span className="font-semibold uppercase tracking-wider text-[11px] text-slate-500">
          Pi Health
        </span>

        {health.cpu_temp_c !== null && health.cpu_temp_c !== undefined && (
          <span className="flex items-center gap-1.5">
            <Thermometer className={`h-3.5 w-3.5 ${tempColorClass(health.cpu_temp_c)}`} />
            <span>CPU:</span>
            <strong className={tempColorClass(health.cpu_temp_c)}>
              {health.cpu_temp_c.toFixed(1)}°C
            </strong>
          </span>
        )}

        {health.ram_pct !== null && health.ram_pct !== undefined && (
          <span className="flex items-center gap-1.5">
            <HardDrive className="h-3.5 w-3.5 text-sky-400" />
            <span>RAM:</span>
            <strong className="text-slate-200">
              {formatMemory(health.ram_used_mb)} / {formatMemory(health.ram_total_mb)}
            </strong>
            <span className="text-slate-500">({health.ram_pct.toFixed(0)}%)</span>
          </span>
        )}

        {health.load_1m !== null && health.load_1m !== undefined && (
          <span className="flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5 text-indigo-400" />
            <span>Load:</span>
            <strong className="text-slate-200">{health.load_1m.toFixed(2)}</strong>
          </span>
        )}

        {health.uptime_hours !== null && health.uptime_hours !== undefined && (
          <span>
            Uptime: <strong className="text-slate-200">{health.uptime_hours.toFixed(1)}h</strong>
          </span>
        )}
      </div>

      {health.tunnel_url && (
        <div className="flex items-center gap-2">
          <Globe className="h-3.5 w-3.5 text-emerald-400" />
          <a
            href={health.tunnel_url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 truncate text-slate-300 underline decoration-slate-700 underline-offset-2 hover:text-emerald-300"
          >
            <span className="max-w-[260px] truncate sm:max-w-none">{health.tunnel_url}</span>
            <ExternalLink className="h-3 w-3 shrink-0 text-slate-500" />
          </a>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700"
            title="Copy Cloudflare Tunnel URL"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      )}
    </footer>
  );
}
