import { Fragment, useState } from "react";
import type { OrderItem } from "../types";
import { formatCurrency, formatMoney } from "../utils/format";
import { readableSymbol } from "../utils/symbol";
import { Card, DataTable, ListRow, Segmented, type Column } from "./ui";

type Filter = "ALL" | "OPEN" | "REJECTED";

const OPEN_STATUSES = new Set(["OPEN", "PENDING", "TRIGGER PENDING", "LIVE"]);
const isOpen = (order: OrderItem) => OPEN_STATUSES.has(order.status.toUpperCase());

const COLUMNS: Column[] = [
  { label: "Time", left: true },
  { label: "Order", left: true },
  { label: "Side", left: true },
  { label: "Filled" },
  { label: "Price" },
  { label: "Margin" },
  { label: "Charges" },
  { label: "Status" },
];

const currencyOf = (order: OrderItem) => (order.exchange === "Zerodha" ? "INR" : "USD");

function describe(order: OrderItem) {
  const currency = currencyOf(order);
  const status = order.status.toUpperCase();
  const text = order.status.toLowerCase();
  const { name, expiry } = readableSymbol(order.symbol, order.exchange);
  return {
    name,
    expiry,
    side: order.side === "BUY" ? "Buy" : "Sell",
    // "2026-12-22 11:02:08" -> "11:02"; anything else is shown as it came.
    time: /\b(\d{2}:\d{2}):\d{2}/.exec(order.timestamp)?.[1] ?? order.timestamp,
    filled: `${order.filled_quantity} of ${order.quantity}`,
    price: order.price > 0 ? formatCurrency(order.price, currency, false, true) : "Market",
    margin: order.margin != null ? formatMoney(order.margin, currency) : null,
    charges: order.charges != null ? formatMoney(order.charges, currency) : null,
    status:
      status === "TRIGGER PENDING"
        ? "Stop-loss" // Our bots only use trigger orders as stop-losses
        : status === "COMPLETE"
          ? "Filled"
          : text.charAt(0).toUpperCase() + text.slice(1),
  };
}

export function OrdersPanel({ orders }: { orders: OrderItem[] }) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const open = orders.filter(isOpen);
  const rejected = orders.filter((o) => o.is_rejected);
  const shown = { ALL: orders, OPEN: open, REJECTED: rejected }[filter];

  return (
    <Card>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="text-[19px] font-bold">Today</h2>
        <Segmented
          label="Filter orders"
          options={[
            ["ALL", `All ${orders.length}`],
            ["OPEN", `Open ${open.length}`],
            ["REJECTED", `Rejected ${rejected.length}`],
          ]}
          value={filter}
          onChange={setFilter}
        />
      </div>

      {shown.length === 0 ? (
        <p className="border-t border-line py-4 text-soft">
          {filter === "ALL" ? "No orders today" : filter === "OPEN" ? "No open orders" : "No rejected orders"}
        </p>
      ) : (
        <>
          <div className="max-md:hidden">
            <DataTable columns={COLUMNS} minWidth={680}>
              {shown.map((order) => {
                const d = describe(order);
                return (
                  <Fragment key={`${order.exchange}-${order.id}`}>
                    <tr>
                      <td className="text-left text-soft" title={order.timestamp}>
                        {d.time}
                      </td>
                      <td className="text-left" title={order.symbol}>
                        <b>{d.name}</b> {d.expiry}
                      </td>
                      <td className="text-left">{d.side}</td>
                      <td>{d.filled}</td>
                      <td>{d.price}</td>
                      <td>{d.margin ?? "--"}</td>
                      <td>{d.charges ?? "--"}</td>
                      <td className={order.is_rejected ? "font-bold text-warn" : ""}>{d.status}</td>
                    </tr>
                    {order.status_message && (
                      <tr className="[&_td]:border-t-0! [&_td]:pt-0!">
                        <td />
                        <td
                          colSpan={7}
                          className={`text-left text-[15px] whitespace-normal! ${order.is_rejected ? "text-warn" : "text-soft"}`}
                        >
                          {order.status_message}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </DataTable>
          </div>
          <ul className="md:hidden">
            {shown.map((order) => {
              const d = describe(order);
              const costs = [d.margin && `Margin ${d.margin}`, d.charges && `Charges ${d.charges}`].filter(Boolean);
              return (
                <ListRow
                  key={`${order.exchange}-${order.id}`}
                  title={`${d.name} ${d.expiry}`}
                  detail={
                    <>
                      {d.side} {d.time}, {d.filled} filled
                      {costs.length > 0 && <div>{costs.join(", ")}</div>}
                      {order.status_message && (
                        <div className={order.is_rejected ? "text-warn" : ""}>{order.status_message}</div>
                      )}
                    </>
                  }
                  value={<span className={order.is_rejected ? "text-warn" : ""}>{d.status}</span>}
                  note={d.price}
                />
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}
