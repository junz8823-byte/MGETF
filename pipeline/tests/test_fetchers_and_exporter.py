"""Offline tests for quotes, macro (cross-year CSV + 10x guard + zero-key), ICI/Farside, news, and exporter reindex."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pytest

from src.export_schemas import REPO_ROOT
from src.exporter import (
    DAILY_CANDLE_DAYS,
    MAX_HISTORY_DAYS,
    build_long_ticker_history,
    dump_strict_json,
    export_snapshot_bundle,
    load_strict_json,
    reindex_stale_history_series,
)
from src.fetchers.flows_aux import (
    fetch_farside_flows,
    fetch_ici_weekly,
    parse_farside_html,
    parse_ici_html,
)
from src.fetchers.macro import (
    apply_10x_yield_guard,
    fetch_macro_data,
    fetch_treasury_series_with_cross_year,
)
from src.fetchers.news import (
    RawArticle,
    canonicalize_url,
    deduplicate_and_filter_news,
    select_round_robin_holdings,
)
from src.fetchers.quotes import (
    FailClosedError,
    build_stale_inheritance,
    enforce_fail_closed,
    fetch_quotes_batch,
)
from src.models import (
    ALL_HISTORY_GROUPS,
    DailySnapshot,
    HistoryGroup,
    UniverseConfig,
    compute_overall_health,
)


@dataclass
class _FakeResp:
    status_code: int
    text: str

    def json(self) -> Any:
        return json.loads(self.text)


class _FakeSession:
    def __init__(self, routes: dict[str, _FakeResp]) -> None:
        self.routes = routes
        self.calls: list[str] = []

    def get(self, url: str, timeout: int = 20) -> _FakeResp:
        self.calls.append(url)
        for key, resp in self.routes.items():
            if key in url:
                return resp
        return _FakeResp(404, "not found")


def _load_config() -> UniverseConfig:
    return UniverseConfig.model_validate(load_strict_json(REPO_ROOT / "config" / "etfs.json"))


def test_quotes_retry_extreme_crosscheck_fail_closed_and_stale_inheritance() -> None:
    cfg = _load_config()
    dates = pd.bdate_range("2026-11-01", "2026-12-18")

    def _df(close_last: float, vol_last: float = 1_000_000.0) -> pd.DataFrame:
        arr = np.full(len(dates), 100.0)
        arr[-1] = close_last
        vols = np.full(len(dates), 1_000_000.0)
        vols[-1] = vol_last
        return pd.DataFrame(
            {"Open": arr, "High": arr * 1.01, "Low": arr * 0.99, "Close": arr, "Volume": vols},
            index=dates,
        )

    # Batch returns SPY ok, GLITCH +50% move, SWAN +45% move, MISS missing
    def _batch_dl(batch: list[str], session: Any) -> pd.DataFrame:
        data: dict[tuple[str, str], Any] = {}
        mapping = {
            "SPY": _df(101.0),
            "GLITCH": _df(150.0, vol_last=0.0),  # divergent / zero vol glitch
            "SWAN": _df(145.0, vol_last=5_000_000.0),  # real black swan confirmed
        }
        for tk in batch:
            if tk in mapping:
                for col in mapping[tk].columns:
                    data[(tk, col)] = mapping[tk][col]
        return pd.DataFrame(data, index=dates)

    retry_counts: dict[str, int] = {}
    sleeps: list[float] = []

    def _single(tk: str, session: Any) -> pd.DataFrame | None:
        retry_counts[tk] = retry_counts.get(tk, 0) + 1
        if tk == "SWAN":
            return _df(145.5, vol_last=5_000_000.0)  # within 2% & Volume > 0 => accept!
        if tk == "GLITCH":
            return _df(190.0, vol_last=0.0)  # >2% diff & zero vol => reject!
        if tk == "MISS" and retry_counts[tk] == 2:
            return _df(102.0)  # recovers on 2nd retry (after 5s and 12s)
        return None

    res = fetch_quotes_batch(
        tickers=["SPY", "GLITCH", "SWAN", "MISS"],
        index_tickers=set(),
        target_date=date(2026, 12, 18),
        session=None,
        sleep_fn=sleeps.append,
        batch_download_fn=_batch_dl,
        single_fetch_fn=_single,
        splits_fetch_fn=lambda tk, s: pd.Series(dtype=float),
        jitter_range=(0.0, 0.0),
    )
    assert "SPY" in res.fresh_tickers
    assert "SWAN" in res.fresh_tickers
    assert "MISS" in res.fresh_tickers
    assert "GLITCH" in res.failed_tickers
    assert res.anomaly_rechecked["SWAN"] == "accepted_black_swan"
    assert res.anomaly_rechecked["GLITCH"] == "rejected_divergent_or_zero_vol"
    assert sleeps == [5.0, 12.0]

    # Fail-Closed: missing SPY or <108/120 core MUST raise
    with pytest.raises(FailClosedError):
        enforce_fail_closed(fresh_tickers={e.ticker for e in cfg.etfs if e.ticker != "SPY"}, config=cfg)
    with pytest.raises(FailClosedError):
        enforce_fail_closed(fresh_tickers={e.ticker for e in cfg.etfs[:107]}, config=cfg)
    assert enforce_fail_closed(fresh_tickers={e.ticker for e in cfg.etfs[:108]}, config=cfg) == (108, 120)

    # Stale inheritance: stale_days=5 -> 6 transitions to delisted_or_suspended & anomaly_level='none'
    mock_snap = DailySnapshot.model_validate(load_strict_json(REPO_ROOT / "web" / "mock-data" / "latest.json"))
    mut = mock_snap.model_dump(mode="json", by_alias=True)
    mut["meta"]["stale_tickers"] = [
        {"ticker": "KSA", "pool": "core", "as_of_date": "2026-12-10", "stale_days": 5}
    ]
    existing = DailySnapshot.model_validate(mut)
    inh_etfs, _, stale_recs = build_stale_inheritance(
        failed_tickers={"KSA", "EWW"},
        config=cfg,
        existing_snapshot=existing,
        target_date_str="2026-12-18",
    )
    assert "delisted_or_suspended" in inh_etfs["KSA"]["flags"]
    assert inh_etfs["KSA"]["volume_flow"]["anomaly_level"] == "none"
    assert "stale" in inh_etfs["EWW"]["flags"]
    rec_map = {r["ticker"]: r["stale_days"] for r in stale_recs}
    assert rec_map == {"KSA": 6, "EWW": 1}


def test_macro_cross_year_treasury_csv_zero_key_and_10x_guard() -> None:
    cfg = _load_config()
    # Early January: 2027 CSV has only 1 row (<2) -> MUST auto-stitch 2026 CSV!
    nom_2027 = 'Date,"3 Mo","2 Yr","10 Yr"\n01/04/2027,4.35,4.70,4.90\n'
    nom_2026 = (
        'Date,"3 Mo","2 Yr","10 Yr"\n'
        "12/31/2026,4.38,4.75,4.95\n"
        "12/30/2026,4.39,4.74,4.94\n"
        "12/29/2026,4.40,4.73,4.93\n"
        "12/28/2026,4.40,4.72,4.92\n"
        "12/24/2026,4.41,4.71,4.91\n"
        "12/23/2026,4.42,4.70,4.85\n"
    )
    real_2027 = 'Date,"10 YR"\n01/04/2027,2.75\n'
    real_2026 = (
        'Date,"10 YR"\n'
        "12/31/2026,2.80\n"
        "12/30/2026,2.79\n"
        "12/29/2026,2.78\n"
        "12/28/2026,2.77\n"
        "12/24/2026,2.76\n"
        "12/23/2026,2.72\n"
    )
    sess = _FakeSession(
        {
            "2027/all?type=daily_treasury_yield_curve": _FakeResp(200, nom_2027),
            "2026/all?type=daily_treasury_yield_curve": _FakeResp(200, nom_2026),
            "2027/all?type=daily_treasury_real_yield_curve": _FakeResp(200, real_2027),
            "2026/all?type=daily_treasury_real_yield_curve": _FakeResp(200, real_2026),
        }
    )

    stitched = fetch_treasury_series_with_cross_year(
        url_template="https://home.treasury.gov/{year}/all?type=daily_treasury_yield_curve",
        target_date=date(2027, 1, 4),
        session=sess,
    )
    assert date(2027, 1, 4) in stitched
    assert date(2026, 12, 31) in stitched

    # Full zero-key macro call with HYG & IEF frames
    dates = pd.bdate_range("2026-11-20", "2027-01-04")
    frames = {
        "HYG": pd.DataFrame({"Close": np.linspace(78.0, 80.0, len(dates))}, index=dates),
        "IEF": pd.DataFrame({"Close": np.linspace(94.0, 93.0, len(dates))}, index=dates),
    }
    sess2 = _FakeSession(
        {
            "2027/all?type=daily_treasury_yield_curve": _FakeResp(200, nom_2027),
            "2026/all?type=daily_treasury_yield_curve": _FakeResp(200, nom_2026),
            "2027/all?type=daily_treasury_real_yield_curve": _FakeResp(200, real_2027),
            "2026/all?type=daily_treasury_real_yield_curve": _FakeResp(200, real_2026),
        }
    )
    out = fetch_macro_data(
        config=cfg,
        target_date=date(2027, 1, 4),
        frames=frames,
        session=sess2,
        fred_api_key=None,
    )
    by_id = {m["id"]: m for m in out.macro_series}
    assert out.macro_health == {"status": "zero_key_treasury", "source": "us_treasury"}
    assert by_id["dgs10"]["value"] == 4.90
    assert by_id["dgs10"]["chg_5d"] == pytest.approx(4.90 - 4.91, abs=1e-6)
    assert by_id["t10y2y"]["value"] == pytest.approx(0.20, abs=1e-6)
    assert by_id["t10yie"]["value"] == pytest.approx(2.15, abs=1e-6)
    assert by_id["hy_oas"]["source"] == "etf_proxy"
    assert by_id["hy_oas"]["is_proxy"] is True
    assert by_id["nfci"]["status"] == "unavailable_no_key"
    assert compute_overall_health("ok", out.macro_health["status"], "zero_key_rss", "fallback_template_no_key") == "zero_key_ok"

    # 10x cross-ratio guard
    val_norm, prev_norm, scaled = apply_10x_yield_guard(49.8, 49.5, 4.98)
    assert scaled is True
    assert val_norm == pytest.approx(4.98)
    assert prev_norm == pytest.approx(4.95)
    val_same, _, scaled2 = apply_10x_yield_guard(4.98, 4.95, 4.98)
    assert scaled2 is False
    assert val_same == pytest.approx(4.98)


def test_ici_sum_validation_cache_skip_and_farside_challenge_degrade() -> None:
    good_ici = """
    <table>
      <tr><th></th><th>12/9/2026</th><th>12/2/2026</th></tr>
      <tr><td>Domestic</td><td>1,000</td><td>2,000</td></tr>
      <tr><td>World</td><td>500</td><td>-200</td></tr>
      <tr><td>Hybrid</td><td>-100</td><td>-100</td></tr>
      <tr><td>Taxable</td><td>600</td><td>300</td></tr>
      <tr><td>Municipal</td><td>200</td><td>100</td></tr>
      <tr><td>Commodity</td><td>100</td><td>50</td></tr>
      <tr><td>Total</td><td>2,300</td><td>2,150</td></tr>
    </table>
    """
    parsed = parse_ici_html(good_ici)
    assert parsed is not None
    assert len(parsed) == 2
    assert parsed[-1]["week_ending"] == "2026-12-09"
    assert parsed[-1]["total"] == 2300.0

    # Bad sum (>2% mismatch) MUST be rejected
    bad_ici = good_ici.replace("2,300", "9,999")
    assert parse_ici_html(bad_ici) is None

    # Cache <7d on Friday (non-Wed/Thu) skips HTTP fetch completely
    sess = _FakeSession({})
    ici_obj, ici_h, _ = fetch_ici_weekly(
        target_date=date(2026, 12, 14),
        session=sess,
        cache={"ici_weeks": parsed},
        now_utc=datetime(2026, 12, 14, 23, 30, tzinfo=UTC),  # Mon ET
    )
    assert sess.calls == []
    assert ici_obj["status"] == "ok"
    assert ici_h["week_ending"] == "2026-12-09"

    # Farside parser with parenthesized negatives, commas, and multi-row ETH header (Fee/Staking/Seed/spacer)
    farside_html = """
    <table>
      <tr><th></th><th></th><th></th><th>Total</th></tr>
      <tr><th></th><th>IBIT</th><th>FBTC</th><th></th></tr>
      <tr><td>Fee</td><td>0.25%</td><td>0.25%</td><td></td></tr>
      <tr><td>Staking fee</td><td>N/A</td><td>10%</td><td></td></tr>
      <tr><td>Seed</td><td>10.6</td><td>104.7</td><td>115.3</td></tr>
      <tr></tr>
      <tr><td>17 Dec 2026</td><td>1,119.9</td><td>(100.0)</td><td>1,019.9</td></tr>
      <tr><td>18 Dec 2026</td><td>300.0</td><td>50.0</td><td>350.0</td></tr>
      <tr><td>Total</td><td>50,000</td><td>9,000</td><td>59,000</td></tr>
    </table>
    """
    fs_asset, fs_date = parse_farside_html(farside_html, target_date=date(2026, 12, 18))
    assert fs_date == "2026-12-18"
    assert fs_asset is not None
    assert fs_asset["flow_1d"] == 350.0
    assert fs_asset["flow_5d"] == pytest.approx(1369.9)
    assert fs_asset["top_funds"][0] == {"ticker": "IBIT", "flow_1d": 300.0}

    # Cloudflare 403 / challenge immediately degrades to cache (<=5d stale, >5d unavailable)
    cf_sess = _FakeSession({"farside.co.uk": _FakeResp(403, "Just a moment... cf-turnstile")})
    fs_obj, _, _ = fetch_farside_flows(
        target_date=date(2026, 12, 18),
        session=cf_sess,
        cache={"farside": {"btc": fs_asset, "btc_date": "2026-12-16", "eth": None, "eth_date": None}},
    )
    assert fs_obj["status"] == "stale"
    assert len(cf_sess.calls) == 2  # 1 BTC + 1 ETH, NO retries!

    fs_expired, _, _ = fetch_farside_flows(
        target_date=date(2026, 12, 18),
        session=cf_sess,
        cache={"farside": {"btc": fs_asset, "btc_date": "2026-12-01", "eth": None, "eth_date": None}},
    )
    assert fs_expired["status"] == "unavailable"
    assert fs_expired["btc"] is None


def test_news_dedup_priority_fluff_url_strip_and_round_robin() -> None:
    cfg = _load_config()
    now = datetime(2026, 12, 18, 22, 0, tzinfo=UTC)

    # Round-Robin top_holdings <=10
    sector_etfs = [e for e in cfg.etfs if e.top_holdings][:6]
    rr = select_round_robin_holdings(sector_etfs, limit=10)
    assert len(rr) == 10
    assert len({h for h, _ in rr}) == 10

    assert canonicalize_url("https://example.com/news/abc/?utm_source=x&fbclid=1&id=42#top") == "https://example.com/news/abc?id=42"

    raw = [
        # Duplicate topic across providers -> finnhub must beat google_news_rss
        RawArticle(
            title_en="Semiconductor surge as foundry packaging capacity expands rapidly",
            url="https://news.google.com/a?utm_source=g",
            source="Google News",
            provider="google_news_rss",
            published_at=now - timedelta(hours=1),
            tickers=["SMH"],
            requires_proxy=True,
        ),
        RawArticle(
            title_en="Semiconductor surge as foundry packaging capacity expands",
            url="https://reuters.com/tech/chips?utm_medium=rss",
            source="Reuters",
            provider="finnhub",
            published_at=now - timedelta(hours=2),
            tickers=["SMH"],
            requires_proxy=False,
        ),
        # Fluff headline -> filtered out
        RawArticle(
            title_en="Top 5 Stocks to Buy Now Before You Retire a Millionaire",
            url="https://fool.com/clickbait",
            source="Motley Fool",
            provider="yahoo_news",
            published_at=now - timedelta(hours=1),
            tickers=["SPY"],
            requires_proxy=False,
        ),
        # Outside 36h window -> filtered out
        RawArticle(
            title_en="Federal Reserve policy minutes highlight patient stance on inflation",
            url="https://reuters.com/old-article",
            source="Reuters",
            provider="finnhub",
            published_at=now - timedelta(hours=40),
            tickers=["TLT"],
            requires_proxy=False,
        ),
    ]
    out = deduplicate_and_filter_news(raw_articles=raw, all_etfs=list(cfg.etfs), reference_time=now)
    assert len(out) == 1
    assert out[0]["id"] == "N1"
    assert out[0]["provider"] == "finnhub"
    assert out[0]["requires_proxy"] is False
    assert "utm_medium" not in out[0]["url"]


def test_stale_history_reindex_and_archive_60_file_prune(tmp_path: Path) -> None:
    # 1. Stale curve MUST align by date dictionary and place None on shifted new day
    prev_dates = ["2026-12-15", "2026-12-16", "2026-12-17"]
    prev_series = {
        "close": [100.0, 102.0, 104.0],
        "ma200": [95.0, 95.5, 96.0],
        "volume": [1000, 1100, 1200],
        "high_52w": 104.0,
    }
    new_dates = ["2026-12-16", "2026-12-17", "2026-12-18"]
    reindexed = reindex_stale_history_series(prev_dates, prev_series, new_dates)
    assert reindexed["close"] == [102.0, 104.0, None]
    assert reindexed["ma200"] == [95.5, 96.0, None]
    assert reindexed["volume"] == [1100, 1200, None]
    assert reindexed["high_52w"] == 104.0

    # 2. Archive pruning keeps exact latest <=60 descending files
    mock_dir = REPO_ROOT / "web" / "mock-data"
    snap_raw = load_strict_json(mock_dir / "latest.json")
    hist_groups = {
        grp: HistoryGroup.model_validate(load_strict_json(mock_dir / "history" / f"{grp}.json"))
        for grp in ALL_HISTORY_GROUPS
    }

    state_dir = tmp_path / "state"
    arch_dir = state_dir / "public_data" / "archive"
    arch_dir.mkdir(parents=True)
    # Seed 64 historical archive files before 2026-12-18
    base_d = date(2026, 12, 17)
    for i in range(64):
        d_str = (base_d - timedelta(days=i)).isoformat()
        (arch_dir / f"{d_str}.json").write_text("{}", encoding="utf-8")

    out_dir = tmp_path / "out"
    manifest = export_snapshot_bundle(
        snapshot_dict=snap_raw,
        history_groups=hist_groups,
        state_dir=state_dir,
        output_dir=out_dir,
    )
    assert len(manifest.available_dates) == 60
    assert manifest.available_dates[0] == "2026-12-18"
    assert manifest.available_dates == sorted(manifest.available_dates, reverse=True)
    disk_archives = list((out_dir / "archive").glob("*.json"))
    assert len(disk_archives) == 60
    assert not (out_dir / ".skip_deploy").exists()


def test_build_long_ticker_history_ohlcv_hybrid_split_envelope_and_fallbacks() -> None:
    assert MAX_HISTORY_DAYS == 252
    assert DAILY_CANDLE_DAYS == 504
    assert build_long_ticker_history(pd.DataFrame()) == []
    assert build_long_ticker_history(pd.DataFrame({"Open": [100.0]})) == []

    # 1. >504-row daily + W-FRI weekly hybrid split with real trading dates (holiday Friday dropped)
    all_bdays = pd.bdate_range("2024-01-02", "2026-12-18")
    # Drop Good Friday 2024-03-29 so that week's real last session in `older` is Thu 2024-03-28
    trading_days = all_bdays[all_bdays != pd.Timestamp("2024-03-29")]
    assert len(trading_days) > 700

    n = len(trading_days)
    closes = np.linspace(200.0, 450.0, n)
    opens = closes - 1.25
    highs = closes + 2.50
    lows = closes - 2.75
    vols = np.full(n, 100_000.0)

    # Set deterministic values on Mon..Thu of 2024-03-25..2024-03-28 to verify exact W-FRI OHLCV math
    wk_mask = (trading_days >= pd.Timestamp("2024-03-25")) & (
        trading_days <= pd.Timestamp("2024-03-28")
    )
    wk_indices = np.flatnonzero(wk_mask)
    assert len(wk_indices) == 4
    opens[wk_indices] = [210.10, 212.00, 211.50, 214.00]
    highs[wk_indices] = [213.00, 219.45, 215.00, 216.20]
    lows[wk_indices] = [209.50, 207.15, 210.00, 213.10]
    closes[wk_indices] = [212.20, 211.80, 214.10, 215.85]
    vols[wk_indices] = [10_000.0, 20_000.0, 30_000.0, 40_000.0]

    tz_idx = trading_days.tz_localize("America/New_York")
    df_long = pd.DataFrame(
        {"Open": opens, "High": highs, "Low": lows, "Close": closes, "Volume": vols},
        index=tz_idx,
    )
    # Inject an earlier duplicate bar for the final date to verify deduplication keeps last
    dup_row = pd.DataFrame(
        {"Open": [999.0], "High": [999.0], "Low": [999.0], "Close": [999.0], "Volume": [1.0]},
        index=pd.DatetimeIndex([pd.Timestamp("2026-12-18 09:30", tz="America/New_York")]),
    )
    df_with_dup = pd.concat(
        [
            dup_row,
            df_long.iloc[:-1],
            pd.DataFrame(
                {
                    "Open": [opens[-1]],
                    "High": [highs[-1]],
                    "Low": [lows[-1]],
                    "Close": [closes[-1]],
                    "Volume": [vols[-1]],
                },
                index=pd.DatetimeIndex([pd.Timestamp("2026-12-18 16:00", tz="America/New_York")]),
            ),
        ]
    )

    pts = build_long_ticker_history(df_with_dup)
    assert len(pts) > DAILY_CANDLE_DAYS + 40

    daily_pts = pts[-DAILY_CANDLE_DAYS:]
    weekly_pts = pts[:-DAILY_CANDLE_DAYS]
    expected_daily_dates = [d.strftime("%Y-%m-%d") for d in trading_days[-DAILY_CANDLE_DAYS:]]
    assert [p[0] for p in daily_pts] == expected_daily_dates
    assert daily_pts[-1][4] == round(float(closes[-1]), 2)  # kept 16:00 close, not 999.0

    older_date_set = {d.strftime("%Y-%m-%d") for d in trading_days[:-DAILY_CANDLE_DAYS]}
    for wp in weekly_pts:
        assert wp[0] in older_date_set, f"Weekly bar date {wp[0]} is not a real trading date!"
        assert wp[0] < daily_pts[0][0]

    # Holiday week MUST land on real trading Thursday 2024-03-28 (NOT synthetic 2024-03-29)
    wk_by_date = {p[0]: p for p in weekly_pts}
    assert "2024-03-29" not in wk_by_date
    assert wk_by_date["2024-03-28"] == ["2024-03-28", 210.1, 219.45, 207.15, 215.85, 100000]

    for i, bar in enumerate(pts):
        assert len(bar) == 6
        d_str, o, h, low_v, c, v = bar
        if i > 0:
            assert pts[i - 1][0] < d_str
        assert low_v <= min(o, c) <= max(o, c) <= h
        assert isinstance(v, int) and not isinstance(v, bool) and v >= 0

    # 2. Envelope clamping, missing/non-positive/NaN/Inf Open/High/Low/Volume & Close filtering
    messy_dates = pd.to_datetime(
        [
            "2026-12-10",
            "2026-12-11",
            "2026-12-14",
            "2026-12-15",
            "2026-12-16",
            "2026-12-17",
        ]
    )
    messy_df = pd.DataFrame(
        {
            "Open": [105.0, np.nan, -4.0, 90.0, 100.0, 100.0],
            "High": [98.0, np.inf, 0.0, 95.0, 110.0, 110.0],  # row 0 inverted High < Open & Close
            "Low": [112.0, -np.inf, np.nan, 85.0, 95.0, 95.0],  # row 0 inverted Low > Open & Close
            "Close": [100.0, 50.256, 80.5, 0.0, -5.0, np.nan],  # last 3 rows invalid Close -> dropped
            "Volume": [1500.6, -200.0, np.inf, 1000.0, 1000.0, 1000.0],
        },
        index=messy_dates,
    )
    clamped = build_long_ticker_history(messy_df)
    assert clamped == [
        ["2026-12-10", 105.0, 105.0, 100.0, 100.0, 1501],
        ["2026-12-11", 50.26, 50.26, 50.26, 50.26, 0],
        ["2026-12-14", 80.5, 80.5, 80.5, 80.5, 0],
    ]

    # 3. Close-only DataFrame (missing Open, High, Low, Volume columns entirely)
    close_only = pd.DataFrame(
        {"Close": [123.456, 124.1]},
        index=pd.to_datetime(["2026-12-17", "2026-12-18"]),
    )
    assert build_long_ticker_history(close_only) == [
        ["2026-12-17", 123.46, 123.46, 123.46, 123.46, 0],
        ["2026-12-18", 124.1, 124.1, 124.1, 124.1, 0],
    ]


def test_export_snapshot_bundle_writes_ohlcv_tickers_and_strict_no_nan(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        dump_strict_json({"bad": float("nan")})
    with pytest.raises(ValueError):
        dump_strict_json({"bad": float("inf")})

    mock_dir = REPO_ROOT / "web" / "mock-data"
    snap_raw = load_strict_json(mock_dir / "latest.json")
    hist_groups = {
        grp: HistoryGroup.model_validate(load_strict_json(mock_dir / "history" / f"{grp}.json"))
        for grp in ALL_HISTORY_GROUPS
    }

    state_dir = tmp_path / "state"
    state_tickers = state_dir / "public_data" / "history" / "tickers"
    state_tickers.mkdir(parents=True)
    preserved_payload = dump_strict_json(
        {
            "ticker": "TLT",
            "as_of": "2026-12-17",
            "granularity": "ohlcv_daily_2y_weekly_10y",
            "points": [["2026-12-17", 89.5, 90.1, 89.2, 89.6, 1200000]],
        }
    )
    (state_tickers / "TLT.json").write_text(preserved_payload, encoding="utf-8")

    dates = pd.bdate_range(end="2026-12-18", periods=620)
    spy_closes = np.linspace(420.0, 612.0, len(dates))
    spy_df = pd.DataFrame(
        {
            "Open": spy_closes * 0.998,
            "High": spy_closes * 1.006,
            "Low": spy_closes * 0.994,
            "Close": spy_closes,
            "Volume": np.full(len(dates), 35_000_000.0),
        },
        index=dates,
    )
    qqq_df = pd.DataFrame(
        {
            "Open": [np.nan, 535.0],
            "High": [530.0, 540.0],
            "Low": [545.0, 532.0],  # row 0 inverted Low > Close -> clamped
            "Close": [536.25, 538.0],
            "Volume": [np.nan, 22_000_000.0],
        },
        index=pd.to_datetime(["2026-12-17", "2026-12-18"]),
    )
    vix_df = pd.DataFrame(
        {"Close": [16.1, 15.42]},
        index=pd.to_datetime(["2026-12-17", "2026-12-18"]),
    )

    out_dir = tmp_path / "out"
    export_snapshot_bundle(
        snapshot_dict=snap_raw,
        history_groups=hist_groups,
        state_dir=state_dir,
        output_dir=out_dir,
        frames={"SPY": spy_df, "QQQ": qqq_df, "^VIX": vix_df},
    )

    out_tickers = out_dir / "history" / "tickers"
    assert not (out_tickers / "^VIX.json").exists()
    assert (out_tickers / "TLT.json").exists()

    spy_pack = load_strict_json(out_tickers / "SPY.json")
    assert spy_pack["ticker"] == "SPY"
    assert spy_pack["as_of"] == "2026-12-18"
    assert spy_pack["granularity"] == "ohlcv_daily_2y_weekly_10y"
    assert len(spy_pack["points"]) > DAILY_CANDLE_DAYS
    assert all(len(pt) == 6 and pt[3] <= min(pt[1], pt[4]) <= max(pt[1], pt[4]) <= pt[2] for pt in spy_pack["points"])

    qqq_pack = load_strict_json(out_tickers / "QQQ.json")
    assert qqq_pack["granularity"] == "ohlcv_daily_2y_weekly_10y"
    assert qqq_pack["points"] == [
        ["2026-12-17", 536.25, 536.25, 536.25, 536.25, 0],
        ["2026-12-18", 535.0, 540.0, 532.0, 538.0, 22000000],
    ]


def test_mock_data_ticker_ohlcv_128_packs_valid() -> None:
    cfg = _load_config()
    expected_tickers = {
        e.ticker for e in (list(cfg.etfs) + list(cfg.watchlist_extra)) if not e.ticker.startswith("^")
    }
    assert len(expected_tickers) == 128

    tickers_dir = REPO_ROOT / "web" / "mock-data" / "history" / "tickers"
    assert tickers_dir.is_dir()
    disk_files = {p.name for p in tickers_dir.iterdir() if p.is_file()}
    assert disk_files == {f"{tk}.json" for tk in expected_tickers}

    for tk in sorted(expected_tickers):
        pack = load_strict_json(tickers_dir / f"{tk}.json")
        assert pack["ticker"] == tk
        assert pack["as_of"] == "2026-12-18"
        assert pack["granularity"] == "ohlcv_daily_2y_weekly_10y"
        pts = pack["points"]
        assert len(pts) > 650
        for idx_pt, bar in enumerate(pts):
            assert len(bar) == 6
            d_str, o, h, low_v, c, v = bar
            if idx_pt > 0:
                assert pts[idx_pt - 1][0] < d_str
            assert low_v > 0 and low_v <= min(o, c) <= max(o, c) <= h
            assert isinstance(v, int) and not isinstance(v, bool) and v >= 0
