export type AuthState =
  | "Authenticated"
  | "Token Expired"
  | "Missing Token"
  | "Auth Error"
  | "Unreachable"
  | "Mock";

export interface ExchangeAuthStatus {
  exchange: "Zerodha" | "Delta";
  status: AuthState;
  detail: string;
}

export interface ExchangePnlSummary {
  realized: number;
  unrealized: number;
  total: number;
  currency: "INR" | "USD";
  day?: number; // PnL since the previous close (Zerodha m2m); total is since entry
}

export interface IndexQuote {
  symbol: string;
  ltp: number;
  change: number;
  change_pct: number;
  open: number;
  high: number;
  low: number;
  prev_close: number;
}

export interface MarginSummary {
  exchange: "Zerodha" | "Delta";
  currency: "INR" | "USD";
  used: number;
  available: number;
  total: number;
  utilization_pct: number;
}

export interface BotHealthItem {
  name: string;
  service: string;
  status: "Running" | "Stopped" | "Unknown";
}

export interface SystemHealth {
  cpu_temp_c?: number | null;
  ram_used_mb?: number | null;
  ram_total_mb?: number | null;
  ram_pct?: number | null;
  load_1m?: number | null;
  uptime_hours?: number | null;
  tunnel_url?: string | null;
}

export interface PositionItem {
  id: string;
  exchange: "Zerodha" | "Delta";
  segment: "MCX" | "OPTIONS" | "STOCKS" | "CRYPTO";
  bot_name: string;
  symbol: string;
  side: "LONG" | "SHORT";
  quantity: number;
  entry_price: number;
  ltp: number;
  notional_value?: number;
  realized_pnl: number;
  unrealized_pnl: number;
  total_pnl: number;
  pnl_pct: number;
  currency: "INR" | "USD";
  product: string;
  holding_days?: number | null; // IST calendar days since entry, 0 = opened today
  holding_days_at_least?: boolean; // the real entry is older than the records we have
  strike?: number | null;
  expiry?: string | null;
  option_type?: "CE" | "PE" | null;
  leverage?: number | null;
  mark_price?: number | null;
  liquidation_price?: number | null;
  stop_loss_price?: number | null; // stop reached first: Delta's order or the bot's trailing stop
  stop_loss_trailing?: boolean;
  stop_loss_pnl?: number | null; // PnL if the stop fills at its price, before fees/slippage
  partial_exit_price?: number | null; // where the bot sells part of the position; null once done
  partial_exit_done?: boolean;
}

export interface HoldingItem {
  symbol: string;
  exchange: string;
  quantity: number;
  average_price: number;
  ltp: number;
  invested_value: number;
  current_value: number;
  day_pnl: number;
  overall_pnl: number;
  pnl_pct: number;
  sector: string;
  industry?: string;
  t1_quantity: number;
}

export interface OrderItem {
  id: string;
  exchange: "Zerodha" | "Delta";
  segment: "MCX" | "OPTIONS" | "STOCKS" | "CRYPTO";
  symbol: string;
  side: "BUY" | "SELL";
  order_type: string;
  quantity: number;
  filled_quantity: number;
  price: number;
  margin?: number | null;
  charges?: number | null;
  status: string;
  is_rejected: boolean;
  status_message: string;
  timestamp: string;
  tag: string;
}

export interface SegmentPnlItem {
  segment: string;
  exchange: "Zerodha" | "Delta";
  currency: "INR" | "USD";
  pnl: number;
  position_count: number;
}

export interface PnlPoint {
  timestamp: string;
  zerodha_pnl: number;
  delta_pnl: number;
}

export interface PaperTradeItem {
  id: string;
  date: string;
  kind: "FUTURE" | "OPTION";
  contract: string; // empty when the trade was missed
  side?: "BUY" | "SELL" | null;
  lots: number;
  entry_price?: number | null;
  exit_price?: number | null;
  charges?: number | null;
  net_pnl?: number | null; // after charges; only for CLOSED
  status: "OPEN" | "CLOSED" | "MISSED";
  note: string;
}

export interface PaperEvening {
  date: string;
  status: string; // "running", "done" or why the evening was not traded
  contract: string;
  range_high?: number | null;
  range_low?: number | null;
  lots?: number | null; // futures lots; 0 = the risk limit allows no trade
}

// mcx-comm's simulated trades (INR), kept apart from the real positions, orders and PnL
export interface PaperTrading {
  error: string;
  evening?: PaperEvening | null;
  trades: PaperTradeItem[];
}

export interface DashboardData {
  mode: "LIVE" | "MOCK";
  updated_at: string;
  auth_statuses: ExchangeAuthStatus[];
  zerodha_pnl: ExchangePnlSummary;
  delta_pnl: ExchangePnlSummary;
  nifty?: IndexQuote | null;
  commodities?: IndexQuote[];
  margins: MarginSummary[];
  bot_health: BotHealthItem[];
  system_health?: SystemHealth | null;
  positions: PositionItem[];
  holdings: HoldingItem[];
  orders: OrderItem[];
  segment_breakdown: SegmentPnlItem[];
  pnl_history: PnlPoint[];
  paper?: PaperTrading;
}
