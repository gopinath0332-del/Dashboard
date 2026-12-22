import { Check, TriangleAlert } from "lucide-react";
import type { Alert } from "../utils/alerts";

interface Props {
  alerts: Alert[];
  /** False when a tile already shows a stop-loss warning, so the page never says all is well above it. */
  allClear: boolean;
  onOpenOrders: () => void;
}

export function AlertBar({ alerts, allClear, onOpenOrders }: Props) {
  return (
    <div role="status" className="empty:hidden">
      {alerts.length > 0 ? (
        <ul className="space-y-2 rounded-[20px] bg-alert px-5 py-3.5 text-[17px]/[1.35] font-bold text-alert-ink">
          {alerts.map((a) => (
            <li key={a.id} className="flex items-center gap-3">
              <TriangleAlert className="size-[22px] shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 break-words">{a.text}</span>
              {a.opensOrders && (
                <button type="button" onClick={onOpenOrders} className="shrink-0 py-1 text-[15px] underline underline-offset-2">
                  View orders
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : allClear ? (
        <div className="flex items-center gap-2.5 text-soft">
          <Check className="size-5" aria-hidden />
          Nothing needs you
        </div>
      ) : null}
    </div>
  );
}
