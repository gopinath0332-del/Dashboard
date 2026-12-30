from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

from app.models import (
    BotHealthItem,
    DashboardResponse,
    ExchangeAuthStatus,
    ExchangePnlSummary,
    HoldingItem,
    IndexQuote,
    MarginSummary,
    OrderItem,
    PaperEvening,
    PaperTradeItem,
    PaperTrading,
    PnlPoint,
    PositionItem,
    SegmentPnlItem,
    SystemHealth,
)
from app.services.sectors import industry_for, sector_for

IST = timezone(timedelta(hours=5, minutes=30))


def _mock_paper(now: datetime) -> PaperTrading:
    today, before = now.strftime("%Y-%m-%d"), (now - timedelta(days=1)).strftime("%Y-%m-%d")
    return PaperTrading(
        evening=PaperEvening(date=today, status="running", contract="CRUDEOILM27JANFUT",
                             range_high=7150.0, range_low=7110.0, lots=2),
        trades=[
            PaperTradeItem(id=f"OPTION-{today}-1", date=today, kind="OPTION", contract="CRUDEOILM27JAN7150CE",
                           side="BUY", lots=3, entry_price=200.0, status="OPEN", note="Entry 18:20:05"),
            PaperTradeItem(id=f"OPTION-{before}-2", date=before, kind="OPTION", status="MISSED",
                           note="no option price within a minute of the signal"),
            PaperTradeItem(id=f"OPTION-{before}-1", date=before, kind="OPTION", contract="CRUDEOILM27JAN7100PE",
                           side="BUY", lots=3, entry_price=200.0, exit_price=180.0, charges=60.0, net_pnl=-660.0,
                           status="CLOSED", note="Entry 18:10:04, exit 19:02:11 by stop loss"),
            PaperTradeItem(id=f"FUTURE-{before}-2", date=before, kind="FUTURE", contract="CRUDEOILM27JANFUT",
                           side="BUY", lots=2, entry_price=7150.0, exit_price=7230.0, charges=100.0, net_pnl=1500.0,
                           status="CLOSED", note="Paper trade, reversal. Entry 19:05:00, exit 23:15:00 by square-off."),
            PaperTradeItem(id=f"FUTURE-{before}-1", date=before, kind="FUTURE", contract="CRUDEOILM27JANFUT",
                           side="SELL", lots=2, entry_price=7110.0, exit_price=7150.0, charges=100.0, net_pnl=-900.0,
                           status="CLOSED", note="Paper trade. Entry 18:10:00, exit 19:02:00 by stop-loss."),
        ],
    )


# symbol, qty, average price, ltp, day change per share
_MOCK_HOLDINGS = [
    ("TCS", 15, 3890.0, 4125.0, 28.0),
    ("INFY", 20, 1510.0, 1498.0, -9.5),
    ("HDFCBANK", 40, 1640.0, 1712.5, 7.75),
    ("ICICIBANK", 30, 1180.0, 1342.0, 12.0),
    ("SBIN", 50, 815.0, 822.0, -4.0),
    ("BAJFINANCE", 25, 905.0, 1010.0, 6.0),
    ("SUNPHARMA", 18, 1720.0, 1655.0, -11.0),
    ("CIPLA", 20, 1490.0, 1512.0, 3.0),
    ("BEL", 120, 285.0, 402.0, 5.5),
    ("SIEMENS", 6, 3350.0, 3120.0, -42.0),
    ("MARUTI", 3, 12400.0, 15850.0, 110.0),
    ("M&M", 12, 3050.0, 3480.0, -15.0),
    ("ITC", 100, 428.0, 405.0, -1.2),
    ("TITAN", 10, 3420.0, 3610.0, 18.0),
    ("TRENT", 8, 5450.0, 4280.0, -65.0),
    ("RELIANCE", 25, 1390.0, 1465.0, 8.0),
    ("TATASTEEL", 150, 152.0, 171.0, 1.4),
    ("LT", 9, 3580.0, 3920.0, 21.0),
    ("DLF", 30, 790.0, 742.0, -6.5),
    ("GOLDBEES", 200, 68.0, 96.0, 0.6),
]


def _mock_holding(symbol: str, qty: int, avg: float, ltp: float, day_change: float) -> HoldingItem:
    return HoldingItem(
        symbol=symbol,
        exchange="NSE",
        quantity=qty,
        average_price=avg,
        ltp=ltp,
        invested_value=round(avg * qty, 2),
        current_value=round(ltp * qty, 2),
        day_pnl=round(day_change * qty, 2),
        overall_pnl=round((ltp - avg) * qty, 2),
        pnl_pct=round((ltp / avg - 1) * 100, 2),
        sector=sector_for(symbol),
        industry=industry_for(symbol),
        t1_quantity={"TCS": qty, "ITC": 40}.get(symbol, 0),  # one unsettled, one partly settled
    )


def build_mock_dashboard() -> DashboardResponse:
    now = datetime.now(IST)

    positions = [
        PositionItem(
            id="mock-mcx-gold",
            exchange="Zerodha",
            segment="MCX",
            bot_name="Zerodha-MCX",
            symbol="GOLDM26DECFUT",
            side="LONG",
            quantity=2,
            entry_price=76420.0,
            ltp=76695.0,
            realized_pnl=1850.0,
            unrealized_pnl=5500.0,
            total_pnl=7350.0,
            pnl_pct=1.44,
            currency="INR",
            product="NRML",
            holding_days=12,
        ),
        PositionItem(
            id="mock-mcx-crude",
            exchange="Zerodha",
            segment="MCX",
            bot_name="Zerodha-MCX",
            symbol="CRUDEOIL26DECFUT",
            side="SHORT",
            quantity=-100,
            entry_price=5890.0,
            ltp=5908.0,
            realized_pnl=0.0,
            unrealized_pnl=-1800.0,
            total_pnl=-1800.0,
            pnl_pct=-0.31,
            currency="INR",
            product="MIS",
            holding_days=0,
        ),
        PositionItem(
            id="mock-opt-nifty",
            exchange="Zerodha",
            segment="OPTIONS",
            bot_name="Zerodha-Options",
            symbol="NIFTY26DEC24500CE",
            side="LONG",
            quantity=150,
            entry_price=142.5,
            ltp=178.0,
            realized_pnl=2400.0,
            unrealized_pnl=5325.0,
            total_pnl=7725.0,
            pnl_pct=24.91,
            currency="INR",
            product="MIS",
            strike=24500.0,
            expiry="26-DEC-2026",
            option_type="CE",
        ),
        PositionItem(
            id="mock-eq-reliance",
            exchange="Zerodha",
            segment="STOCKS",
            bot_name="Zerodha-Stocks",
            symbol="RELIANCE",
            side="LONG",
            quantity=50,
            entry_price=1284.0,
            ltp=1296.5,
            realized_pnl=0.0,
            unrealized_pnl=625.0,
            total_pnl=625.0,
            pnl_pct=0.97,
            currency="INR",
            product="CNC",
            holding_days=3,
            holding_days_at_least=True,
        ),
        PositionItem(
            id="mock-delta-btc",
            exchange="Delta",
            segment="CRYPTO",
            bot_name="Delta-Crypto",
            symbol="BTCUSD",
            side="LONG",
            quantity=0.25,
            entry_price=96400.0,
            ltp=97280.0,
            realized_pnl=42.5,
            unrealized_pnl=220.0,
            total_pnl=262.5,
            pnl_pct=9.12,
            currency="USD",
            leverage=10.0,
            holding_days=1,
            mark_price=97275.0,
            liquidation_price=87120.0,
            stop_loss_price=95300.0,
            stop_loss_trailing=True,
            stop_loss_pnl=-275.0,  # (95300 - 96400) x 0.25
            partial_exit_price=98600.0,
        ),
        PositionItem(
            id="mock-delta-eth",
            exchange="Delta",
            segment="CRYPTO",
            bot_name="Delta-Crypto",
            symbol="ETHUSD",
            side="SHORT",
            quantity=-2.0,
            entry_price=3420.0,
            ltp=3445.0,
            realized_pnl=18.0,
            unrealized_pnl=-50.0,
            total_pnl=-32.0,
            pnl_pct=-3.65,
            currency="USD",
            leverage=5.0,
            mark_price=3444.5,
            liquidation_price=4095.0,
        ),
    ]

    orders = [
        OrderItem(
            id="ORD-9012",
            exchange="Zerodha",
            segment="OPTIONS",
            symbol="NIFTY26DEC24500CE",
            side="BUY",
            order_type="LIMIT",
            quantity=150,
            filled_quantity=150,
            price=142.5,
            margin=21375.0,
            charges=64.35,
            status="COMPLETE",
            is_rejected=False,
            timestamp=now.strftime("%Y-%m-%d 09:34:12"),
            tag="bot_options",
        ),
        OrderItem(
            id="ORD-9013",
            exchange="Zerodha",
            segment="MCX",
            symbol="CRUDEOIL26DECFUT",
            side="SELL",
            order_type="SL-M",
            quantity=100,
            filled_quantity=0,
            price=5945.0,
            status="TRIGGER PENDING",
            is_rejected=False,
            timestamp=now.strftime("%Y-%m-%d 10:15:40"),
            tag="bot_mcx",
        ),
        OrderItem(
            id="ORD-9014",
            exchange="Zerodha",
            segment="OPTIONS",
            symbol="BANKNIFTY26DEC52800PE",
            side="BUY",
            order_type="MARKET",
            quantity=60,
            filled_quantity=0,
            price=0.0,
            status="REJECTED",
            is_rejected=True,
            status_message="Insufficient funds: Required 18540.00, Available 12100.00",
            timestamp=now.strftime("%Y-%m-%d 11:02:08"),
            tag="bot_options",
        ),
        OrderItem(
            id="DLT-4421",
            exchange="Delta",
            segment="CRYPTO",
            symbol="BTCUSD",
            side="BUY",
            order_type="LIMIT",
            quantity=0.25,
            filled_quantity=0.25,
            price=96400.0,
            margin=240.99,
            charges=12.05,
            status="FILLED",
            is_rejected=False,
            timestamp=now.strftime("%Y-%m-%d 08:10:05"),
        ),
    ]

    # Generate smooth sample intraday curve up to current time
    pnl_history: list[PnlPoint] = []
    start_of_day = now.replace(hour=9, minute=0, second=0, microsecond=0)
    if now < start_of_day:
        start_of_day = now - timedelta(hours=4)
    steps = max(12, min(60, int((now - start_of_day).total_seconds() // 600) or 24))
    for i in range(steps + 1):
        t = start_of_day + timedelta(minutes=i * 10)
        frac = i / max(1, steps)
        z_val = round(13900.0 * frac + math.sin(i * 0.6) * 2100.0, 2)
        d_val = round(230.5 * frac + math.cos(i * 0.5) * 45.0, 2)
        pnl_history.append(
            PnlPoint(
                timestamp=t.isoformat(timespec="seconds"),
                zerodha_pnl=z_val,
                delta_pnl=d_val,
            )
        )

    return DashboardResponse(
        mode="MOCK",
        updated_at=now.isoformat(timespec="seconds"),
        auth_statuses=[
            ExchangeAuthStatus(
                exchange="Zerodha",
                status="Mock",
                detail="Simulated data (set MOCK_MODE=false on Pi)",
            ),
            ExchangeAuthStatus(
                exchange="Delta",
                status="Mock",
                detail="Simulated data (set MOCK_MODE=false on Pi)",
            ),
        ],
        zerodha_pnl=ExchangePnlSummary(
            realized=4250.0,
            unrealized=9650.0,
            total=13900.0,
            currency="INR",
            day=5200.0,
        ),
        delta_pnl=ExchangePnlSummary(
            realized=60.5,
            unrealized=170.0,
            total=230.5,
            currency="USD",
        ),
        margins=[
            MarginSummary(
                exchange="Zerodha",
                currency="INR",
                used=312500.0,
                available=187500.0,
                total=500000.0,
                utilization_pct=62.5,
            ),
            MarginSummary(
                exchange="Delta",
                currency="USD",
                used=1450.0,
                available=2550.0,
                total=4000.0,
                utilization_pct=36.3,
            ),
        ],
        bot_health=[
            BotHealthItem(name="Zerodha-MCX", service="zerodha-mcx", status="Running"),
            BotHealthItem(name="Zerodha-Options", service="zerodha-options", status="Running"),
            BotHealthItem(name="Zerodha-Stocks", service="zerodha-stocks", status="Running"),
            BotHealthItem(name="Delta-Crypto", service="delta-crypto", status="Running"),
        ],
        system_health=SystemHealth(
            cpu_temp_c=49.4,
            ram_used_mb=1380,
            ram_total_mb=4096,
            ram_pct=33.7,
            load_1m=0.42,
            uptime_hours=18.5,
            tunnel_url="https://demo-trading-pi.trycloudflare.com",
        ),
        nifty=IndexQuote(
            symbol="NIFTY 50",
            ltp=24582.45,
            change=124.30,
            change_pct=0.51,
            open=24490.00,
            high=24615.80,
            low=24445.10,
            prev_close=24458.15,
        ),
        commodities=[
            IndexQuote(symbol="CRUDEOILM27JANFUT", ltp=7134.00, change=-86.00, change_pct=-1.19,
                       open=7215.00, high=7242.00, low=7108.00, prev_close=7220.00),
            IndexQuote(symbol="GOLDPETAL26DECFUT", ltp=13245.00, change=112.00, change_pct=0.85,
                       open=13150.00, high=13278.00, low=13121.00, prev_close=13133.00),
        ],
        positions=positions,
        holdings=[_mock_holding(*row) for row in _MOCK_HOLDINGS],
        orders=orders,
        segment_breakdown=[
            SegmentPnlItem(segment="MCX", exchange="Zerodha", currency="INR", pnl=5550.0, position_count=2),
            SegmentPnlItem(segment="OPTIONS", exchange="Zerodha", currency="INR", pnl=7725.0, position_count=1),
            SegmentPnlItem(segment="STOCKS", exchange="Zerodha", currency="INR", pnl=625.0, position_count=1),
            SegmentPnlItem(segment="CRYPTO", exchange="Delta", currency="USD", pnl=230.5, position_count=2),
        ],
        pnl_history=pnl_history,
        paper=_mock_paper(now),
    )
