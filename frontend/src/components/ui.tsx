import type { ReactNode } from "react";
import { pnlColorClass } from "../utils/format";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`min-w-0 rounded-[20px] bg-card p-[18px] md:p-[22px] ${className}`}>{children}</section>;
}

/** PnL text with an arrow, so profit and loss can be told apart without colour. */
export function Pnl({ value, children, className = "" }: { value: number; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[0.18em] whitespace-nowrap ${pnlColorClass(value)} ${className}`}>
      {value !== 0 && (
        <svg viewBox="0 0 24 24" className="size-[0.6em] shrink-0" aria-hidden>
          <path d={value > 0 ? "M12 4l10 15H2z" : "M12 20L2 5h20z"} fill="currentColor" />
        </svg>
      )}
      {children}
    </span>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-[14px] bg-raised p-[3px]">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`min-h-11 rounded-[11px] px-3.5 text-[15px] md:min-h-[38px] ${
            value === key ? "bg-ink font-bold text-page" : "text-ink"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export interface Column {
  label: string;
  left?: boolean;
}

/** Plain table that scrolls sideways inside its card when the screen is narrow. */
export function DataTable({ columns, children, minWidth }: { columns: Column[]; children: ReactNode; minWidth: number }) {
  return (
    <div className="overflow-x-auto">
      <table
        style={{ minWidth }}
        className="w-full [&_td]:whitespace-nowrap [&_td]:border-t [&_td]:border-line [&_td]:py-2.5 [&_td]:pl-3 [&_td:first-child]:pl-0"
      >
        <thead>
          <tr className="text-sm text-soft">
            {columns.map((c, i) => (
              <th
                key={c.label}
                scope="col"
                className={`pb-2 font-normal ${i > 0 ? "pl-3" : ""} ${c.left ? "text-left" : "text-right"}`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-right">{children}</tbody>
      </table>
    </div>
  );
}

/** Two-line row used instead of a table on phones. */
export function ListRow({ title, detail, value, note }: { title: ReactNode; detail: ReactNode; value: ReactNode; note: ReactNode }) {
  return (
    <li className="flex justify-between gap-3 border-t border-line py-2.5">
      <div className="min-w-0">
        <div className="font-semibold">{title}</div>
        <div className="text-sm text-soft">{detail}</div>
      </div>
      <div className="shrink-0 text-right">
        <div className="font-bold">{value}</div>
        <div className="text-sm text-soft">{note}</div>
      </div>
    </li>
  );
}
