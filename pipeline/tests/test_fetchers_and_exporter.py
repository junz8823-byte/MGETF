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
