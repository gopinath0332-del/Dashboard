import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { OrderItem } from "../types";
import { formatCurrency } from "../utils/format";

interface Props {
  orders: OrderItem[];
}

export function OrdersPanel({ orders }: Props) {
  const [tab, setTab] = useState<"ALL" | "OPEN" | "REJECTED">("ALL");

  const rejectedCount = orders.filter((o) => o.is_rejected).length;
  const openStatuses = new Set(["OPEN", "PENDING", "TRIGGER PENDING", "LIVE"]);

  const filtered = orders.filter((o) => {
    if (tab === "REJECTED") return o.is_rejected;
    if (tab === "OPEN") return openStatuses.has(o.status.toUpperCase());
    return true;
  });

  return (
    <div className="rounded-md border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-white">Orders & Rejections Feed</h2>
          {rejectedCount > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-xs font-semibold text-rose-300">
              <AlertTriangle className="h-3 w-3" />
              {rejectedCount} Rejected
            </span>
          )}
        </div>

        <div className="flex gap-1 text-xs">
          {(["ALL", "OPEN", "REJECTED"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                tab === t
                  ? "bg-slate-700 text-white"
                  : "bg-slate-800/80 text-slate-400 hover:text-slate-200"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No orders in this view.</p>
        ) : (
          filtered.map((ord) => (
            <div
              key={`${ord.exchange}-${ord.id}`}
              className={`rounded-lg border p-2.5 text-xs ${
                ord.is_rejected
                  ? "border-rose-500/40 bg-rose-950/30"
                  : "border-slate-800 bg-slate-950/60"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                      ord.side === "BUY"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {ord.side}
                  </span>
                  <span className="font-semibold text-white">{ord.symbol}</span>
                  <span className="text-slate-400">
                    {ord.filled_quantity}/{ord.quantity} @{" "}
                    {formatCurrency(ord.price, ord.exchange === "Zerodha" ? "INR" : "USD")}
                  </span>
                  {ord.margin != null && (
                    <span className="text-slate-500">
                      · Margin {formatCurrency(ord.margin, ord.exchange === "Zerodha" ? "INR" : "USD")}
                    </span>
                  )}
                  {ord.charges != null && (
                    <span className="text-amber-300/80">
                      · Charges {formatCurrency(ord.charges, ord.exchange === "Zerodha" ? "INR" : "USD")}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-semibold ${
                      ord.is_rejected
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {/* Our bots only use trigger orders as stop-losses */}
                    {ord.status === "TRIGGER PENDING" ? "STOP LOSS" : ord.status}
                  </span>
                  <span className="text-xs text-slate-500">{ord.timestamp}</span>
                </div>
              </div>
              {ord.status_message && (
                <p className="mt-1 text-xs text-rose-300">{ord.status_message}</p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
