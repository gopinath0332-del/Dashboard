export function formatCurrency(value: number, currency: "INR" | "USD", showSign = false): string {
  const abs = Math.abs(value);
  const formatted =
    currency === "INR"
      ? abs.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
