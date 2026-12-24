export function formatCurrency(
  value: number,
  currency: "INR" | "USD",
  showSign = false,
  smartDecimals = false
): string {
  const abs = Math.abs(value);
  const decimals = smartDecimals && abs > 0 && abs < 1 ? 4 : 2;
  const formatted =
    currency === "INR"
      ? abs.toLocaleString("en-IN", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : abs.toLocaleString("en-US", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        });
  const symbol = currency === "INR" ? "₹" : "$";
  if (value < 0) return `-${symbol}${formatted}`;
  if (showSign && value > 0) return `+${symbol}${formatted}`;
  return `${symbol}${formatted}`;
}

export function formatTime(iso: string): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function pnlColorClass(value: number): string {
  if (value > 0) return "text-emerald-400";
  if (value < 0) return "text-rose-400";
  return "text-slate-300";
}

/**
 * Short money label for tight cells (calendar heatmap).
 * INR uses Indian units (k / L / Cr); USD uses k / M.
 */
export function formatCompactCurrency(value: number, currency: "INR" | "USD"): string {
  const abs = Math.abs(value);
  const symbol = currency === "INR" ? "₹" : "$";
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  let body: string;
  if (currency === "INR" && abs >= 1e7) body = `${(abs / 1e7).toFixed(1)}Cr`;
  else if (currency === "INR" && abs >= 1e5) body = `${(abs / 1e5).toFixed(1)}L`;
  else if (currency === "USD" && abs >= 1e6) body = `${(abs / 1e6).toFixed(1)}M`;
  else if (abs >= 1e3) body = `${(abs / 1e3).toFixed(1)}k`;
  else body = abs.toFixed(0);
  return `${sign}${symbol}${body}`;
}
