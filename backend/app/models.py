from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel


AuthState = Literal[
    "Authenticated",
    "Token Expired",
    "Missing Token",
    "Auth Error",
    "Unreachable",
    "Mock",
]


class ExchangeAuthStatus(BaseModel):
    exchange: Literal["Zerodha", "Delta"]
    status: AuthState
    detail: str = ""


class MarginSummary(BaseModel):
    exchange: Literal["Zerodha", "Delta"]
    currency: Literal["INR", "USD"]
    used: float
    available: float
    total: float
    utilization_pct: float


class PositionItem(BaseModel):
    id: str
    exchange: Literal["Zerodha", "Delta"]
    segment: Literal["MCX", "OPTIONS", "STOCKS", "CRYPTO"]
    bot_name: str
    symbol: str
    side: Literal["LONG", "SHORT"]
    quantity: float
    entry_price: float
    ltp: float
    notional_value: float = 0.0
    realized_pnl: float
    unrealized_pnl: float
    total_pnl: float
    pnl_pct: float
    currency: Literal["INR", "USD"]
    product: str = ""
    holding_days: Optional[int] = None  # IST calendar days since entry, 0 = opened today
    holding_days_at_least: bool = False  # the real entry is older than the records we have
    # Options metadata
    strike: Optional[float] = None
    expiry: Optional[str] = None
    option_type: Optional[Literal["CE", "PE"]] = None
    # Crypto futures metadata
    leverage: Optional[float] = None
    mark_price: Optional[float] = None
    liquidation_price: Optional[float] = None
    stop_loss_price: Optional[float] = None  # stop reached first: Delta's order or the bot's trailing stop
    stop_loss_trailing: bool = False
    stop_loss_pnl: Optional[float] = None  # PnL if the stop fills at its price, before fees/slippage
    partial_exit_price: Optional[float] = None  # where the bot sells part of the position; None once done
    partial_exit_done: bool = False


class OrderItem(BaseModel):
    id: str
    exchange: Literal["Zerodha", "Delta"]
    segment: Literal["MCX", "OPTIONS", "STOCKS", "CRYPTO"]
    symbol: str
    side: Literal["BUY", "SELL"]
    order_type: str
    quantity: float
    filled_quantity: float
    price: float
    margin: Optional[float] = None  # margin the order blocks at its price
    charges: Optional[float] = None  # brokerage + taxes/fees paid on the filled part
    status: str
    is_rejected: bool = False
    status_message: str = ""
    timestamp: str
    tag: str = ""


class BotHealthItem(BaseModel):
    name: str
    service: str
    status: Literal["Running", "Stopped", "Unknown"]


class SystemHealth(BaseModel):
    cpu_temp_c: Optional[float] = None
    ram_used_mb: Optional[float] = None
    ram_total_mb: Optional[float] = None
    ram_pct: Optional[float] = None
    load_1m: Optional[float] = None
    uptime_hours: Optional[float] = None
    tunnel_url: Optional[str] = None


class SegmentPnlItem(BaseModel):
    segment: str
    exchange: Literal["Zerodha", "Delta"]
    currency: Literal["INR", "USD"]
    pnl: float
    position_count: int


class PnlPoint(BaseModel):
    timestamp: str
    zerodha_pnl: float
    delta_pnl: float


class HoldingItem(BaseModel):
    symbol: str
    exchange: str
    quantity: float
    average_price: float
    ltp: float
    invested_value: float
    current_value: float
    day_pnl: float
    overall_pnl: float
    pnl_pct: float
    sector: str = "Other"  # NSE
    industry: str = ""  # TradingView; its labels do not nest under the NSE sector
    t1_quantity: float = 0.0  # part of `quantity` bought but not yet settled in demat


class ExchangePnlSummary(BaseModel):
    realized: float
    unrealized: float
    total: float
    currency: Literal["INR", "USD"]
    # PnL since the previous close (Kite m2m); `total` is since entry. Zerodha only, used by the PnL chart.
    day: float = 0.0


class IndexQuote(BaseModel):
    symbol: str
    ltp: float
    change: float
    change_pct: float
    open: float
    high: float
    low: float
    prev_close: float


class PaperTradeItem(BaseModel):
    id: str
    date: str
    kind: Literal["FUTURE", "OPTION"]
    contract: str = ""  # empty when the trade was missed
    side: Optional[Literal["BUY", "SELL"]] = None
    lots: int = 0
    entry_price: Optional[float] = None
    exit_price: Optional[float] = None
    charges: Optional[float] = None
    net_pnl: Optional[float] = None  # after charges; only for CLOSED
    status: Literal["OPEN", "CLOSED", "MISSED"]
    note: str = ""


class PaperEvening(BaseModel):
    date: str
    status: str  # "running", "done" or why the evening was not traded
    contract: str = ""
    range_high: Optional[float] = None
    range_low: Optional[float] = None
    lots: Optional[int] = None  # futures lots; 0 = the risk limit allows no trade


class PaperTrading(BaseModel):
    """mcx-comm's simulated trades (INR). Kept apart from positions, orders and PnL, which are real money."""

    error: str = ""
    evening: Optional[PaperEvening] = None  # the latest recorded evening
    trades: list[PaperTradeItem] = []


class DashboardResponse(BaseModel):
    mode: Literal["LIVE", "MOCK"]
    updated_at: str
    auth_statuses: list[ExchangeAuthStatus]
    zerodha_pnl: ExchangePnlSummary
    delta_pnl: ExchangePnlSummary
    nifty: Optional[IndexQuote] = None
    commodities: list[IndexQuote] = []
    margins: list[MarginSummary]
    bot_health: list[BotHealthItem]
    system_health: Optional[SystemHealth] = None
    positions: list[PositionItem]
    holdings: list[HoldingItem] = []
    orders: list[OrderItem]
    segment_breakdown: list[SegmentPnlItem]
    pnl_history: list[PnlPoint]
    paper: PaperTrading = PaperTrading()
