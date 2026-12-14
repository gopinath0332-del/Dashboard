from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

from app.models import (
    BotHealthItem,
    DailyPnlItem,
    DashboardResponse,
    ExchangeAuthStatus,
    ExchangePnlSummary,
    HoldingItem,
    IndexQuote,
    MarginSummary,
    OrderItem,
    PnlPoint,
    PositionItem,
    SegmentPnlItem,
    SystemHealth,
)

IST = timezone(timedelta(hours=5, minutes=30))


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
            mark_price=97275.0,
            liquidation_price=87120.0,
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
        holdings=[
            HoldingItem(
                symbol="TCS",
                exchange="NSE",
                quantity=15,
                average_price=3890.0,
                ltp=4125.0,
                invested_value=58350.0,
                current_value=61875.0,
                day_pnl=420.0,
                overall_pnl=3525.0,
                pnl_pct=6.04,
            ),
            HoldingItem(
                symbol="HDFCBANK",
                exchange="NSE",
                quantity=40,
                average_price=1640.0,
                ltp=1712.5,
                invested_value=65600.0,
                current_value=68500.0,
                day_pnl=310.0,
                overall_pnl=2900.0,
                pnl_pct=4.42,
            ),
        ],
        orders=orders,
        segment_breakdown=[
            SegmentPnlItem(segment="MCX", exchange="Zerodha", currency="INR", pnl=5550.0, position_count=2),
            SegmentPnlItem(segment="OPTIONS", exchange="Zerodha", currency="INR", pnl=7725.0, position_count=1),
            SegmentPnlItem(segment="STOCKS", exchange="Zerodha", currency="INR", pnl=625.0, position_count=1),
            SegmentPnlItem(segment="CRYPTO", exchange="Delta", currency="USD", pnl=230.5, position_count=2),
        ],
        pnl_history=pnl_history,
        daily_pnl_history=[
            DailyPnlItem(
                date=(now - timedelta(days=offset)).strftime("%Y-%m-%d"),
                zerodha_pnl=round(math.sin(offset * 0.7) * 8500 + 2100, 2),
                delta_pnl=round(math.cos(offset * 0.5) * 180 + 45, 2),
                zerodha_peak=round(abs(math.sin(offset * 0.7) * 9500) + 3200, 2),
                delta_peak=round(abs(math.cos(offset * 0.5) * 210) + 60, 2),
                samples=420,
            )
            for offset in range(29, -1, -1)
        ],
    )
