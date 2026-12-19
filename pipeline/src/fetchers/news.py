"""News collector with Full (Finnhub + Yahoo) and Zero-Key (Yahoo + CNBC RSS + Google RSS) modes.

Implements v2.0.1 blueprint §5.4:
- Full mode: Finnhub /news?category=general + Round-Robin <=10 top_holdings from focus Top <=8 ETFs
  calling /company-news + Yahoo Finance nested item["content"]
- Zero-key mode: Yahoo Finance + CNBC RSS (Chrome UA) + Google News RSS (hard cap <=8 req/day,
  requires_proxy=True)
- 36-hour freshness window + regex clickbait/fluff filter + URL parameter stripping
- English title token Jaccard > 0.65 deduplication (priority: finnhub > yahoo_news > cnbc_rss > google_news_rss)
- Final output capped at <=20 NewsItem dicts (IDs N1..N20)
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import parse_qsl, quote_plus, urlencode, urlsplit, urlunsplit

import feedparser
import yfinance as yf

from src.models import EtfConfigItem, NewsConfidence, NewsProvider, UniverseConfig

logger = logging.getLogger(__name__)

PROVIDER_PRIORITY: dict[NewsProvider, int] = {
    "finnhub": 4,
    "yahoo_news": 3,
    "cnbc_rss": 2,
    "google_news_rss": 1,
}

CNBC_FEEDS = (
    "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114",  # Top News
    "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258",   # Markets
    "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664",   # Finance
)

GOOGLE_RSS_MAX_DAILY_REQS = 8
FINNHUB_MAX_HOLDING_TICKERS = 10
FINAL_NEWS_CAP = 20
JACCARD_DEDUP_THRESHOLD = 0.65

FLUFF_RE = re.compile(
    r"(?i)\b("
    r"top \d+ stocks?|best stocks? to buy|stocks? to buy now|should you buy|"
    r"motley fool|zacks rank|dividend stocks? to buy|retire a millionaire|"
    r"millionaire[- ]maker|meme stocks?|penny stocks?|wallstreetbets|"
    r"watch (this|these) \d* stocks?|unusual options activity|"
    r"pre-?market movers?|after-?hours movers?|why .+ stock is (up|down|moving) today|"
    r"is .+ a buy\??|prediction:? where will .+ be in \d+ years"
    r")\b"
)

TRACKING_PARAMS_PREFIX = ("utm_", "guce_", "fbclid", "gclid", "mc_", "yclid")
TRACKING_PARAMS_EXACT = {
    "guccounter",
    "ref",
    "ocid",
    "cmpid",
    "mod",
    "nsrc",
    "ncid",
    "sr_share",
    "taid",
    "tsrc",
    "partner",
    "yptr",
}

ENGLISH_STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of",
    "with", "by", "from", "as", "is", "are", "was", "were", "be", "been", "being",
    "that", "this", "these", "those", "it", "its", "after", "before", "amid", "over",
    "under", "into", "out", "up", "down", "about", "what", "why", "how", "who",
    "says", "say", "said", "will", "could", "would", "may", "might", "can", "has",
    "have", "had", "not", "no", "new", "more", "most", "very", "just", "all",
    "stock", "stocks", "etf", "etfs", "share", "shares", "market", "markets",
    "wall", "street", "us", "u", "s", "today", "now", "here", "heres",
}


@dataclass
class RawArticle:
    title_en: str
    url: str
    source: str
    provider: NewsProvider
    published_at: datetime
    tickers: list[str]
    requires_proxy: bool


def canonicalize_url(url: str) -> str:
    """Strip tracking query params, fragments, and normalize host/trailing slash."""
    try:
        parts = urlsplit(url.strip())
        if parts.scheme not in ("http", "https") or not parts.netloc:
            return url.strip()
        kept_qs = [
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=False)
            if k.lower() not in TRACKING_PARAMS_EXACT
            and not any(k.lower().startswith(p) for p in TRACKING_PARAMS_PREFIX)
        ]
        clean_path = parts.path.rstrip("/") or "/"
        return urlunsplit(
            (
                parts.scheme.lower(),
                parts.netloc.lower(),
                clean_path,
                urlencode(kept_qs, doseq=True),
                "",
            )
        )
    except Exception:
        return url.strip()


def title_tokens(title: str) -> set[str]:
    """Extract normalized English word tokens minus stopwords for Jaccard dedup."""
    words = re.findall(r"[a-z0-9]+", title.lower())
    return {w for w in words if len(w) >= 2 and w not in ENGLISH_STOPWORDS}


def title_jaccard(t1: str, t2: str) -> float:
    s1 = title_tokens(t1)
    s2 = title_tokens(t2)
    if not s1 or not s2:
        return 0.0
    union = s1 | s2
    return len(s1 & s2) / len(union)


def is_fluff_title(title: str) -> bool:
    clean = title.strip()
    if len(clean) < 15:
        return True
    return bool(FLUFF_RE.search(clean))


def select_round_robin_holdings(
    focus_etfs: list[EtfConfigItem],
    limit: int = FINNHUB_MAX_HOLDING_TICKERS,
) -> list[tuple[str, list[str]]]:
    """Round-Robin pick up to `limit` unique top_holdings across focus ETFs -> [(holding, [etf_tickers])]."""
    holding_to_etfs: dict[str, list[str]] = {}
    ordered_holdings: list[str] = []

    max_depth = max((len(e.top_holdings) for e in focus_etfs), default=0)
    for depth in range(max_depth):
        for etf in focus_etfs:
            if depth >= len(etf.top_holdings):
                continue
            h = etf.top_holdings[depth].strip().upper()
            if not h:
                continue
            if h not in holding_to_etfs:
                if len(ordered_holdings) >= limit:
                    continue
                holding_to_etfs[h] = []
                ordered_holdings.append(h)
            if etf.ticker not in holding_to_etfs[h]:
                holding_to_etfs[h].append(etf.ticker)

    return [(h, holding_to_etfs[h]) for h in ordered_holdings]


def _parse_iso_or_rfc_time(raw: Any) -> datetime | None:
    if raw is None:
        return None
    if isinstance(raw, (int, float)) and raw > 0:
        try:
            return datetime.fromtimestamp(float(raw), tz=UTC)
        except Exception:
            return None
    txt = str(raw).strip()
    if not txt:
        return None
    try:
        dt = datetime.fromisoformat(txt.replace("Z", "+00:00"))
        return dt.astimezone(UTC) if dt.tzinfo else dt.replace(tzinfo=UTC)
    except ValueError:
        pass
    try:
        dt = parsedate_to_datetime(txt)
        return dt.astimezone(UTC) if dt.tzinfo else dt.replace(tzinfo=UTC)
    except Exception:
        return None


def _parse_yahoo_news_items(items: list[dict[str, Any]], ticker: str) -> list[RawArticle]:
    """Parse modern Yahoo Finance nested `item['content']` news payload (with legacy fallback)."""
    articles: list[RawArticle] = []
    for item in items or []:
        if not isinstance(item, dict):
            continue
        content = item.get("content") if isinstance(item.get("content"), dict) else item
        title = str(content.get("title") or "").strip()
        pub_dt = _parse_iso_or_rfc_time(
            content.get("pubDate")
            or content.get("displayTime")
            or content.get("providerPublishTime")
        )
        provider_obj = content.get("provider")
        if isinstance(provider_obj, dict):
            source = str(provider_obj.get("displayName") or "Yahoo Finance").strip()
        else:
            source = str(content.get("publisher") or "Yahoo Finance").strip()

        url = ""
        for key in ("canonicalUrl", "clickThroughUrl"):
            u_obj = content.get(key)
            if isinstance(u_obj, dict) and u_obj.get("url"):
                url = str(u_obj["url"]).strip()
                break
        if not url and content.get("link"):
            url = str(content["link"]).strip()

        if not title or not url or not url.startswith(("http://", "https://")) or pub_dt is None:
            continue
        articles.append(
            RawArticle(
                title_en=title,
                url=url,
                source=source or "Yahoo Finance",
                provider="yahoo_news",
                published_at=pub_dt,
                tickers=[ticker],
                requires_proxy=False,
            )
        )
    return articles


def _fetch_finnhub_news(
    *,
    api_key: str,
    focus_etfs: list[EtfConfigItem],
    target_date: date,
    session: Any,
) -> list[RawArticle]:
    articles: list[RawArticle] = []
    # 1. General market news
    try:
        r = session.get(
            f"https://finnhub.io/api/v1/news?category=general&token={api_key}",
            timeout=15,
        )
        if r.status_code == 200:
            for item in r.json()[:40]:
                title = str(item.get("headline") or "").strip()
                url = str(item.get("url") or "").strip()
                pub_dt = _parse_iso_or_rfc_time(item.get("datetime"))
                src = str(item.get("source") or "Finnhub").strip()
                if title and url.startswith(("http://", "https://")) and pub_dt is not None:
                    articles.append(
                        RawArticle(
                            title_en=title,
                            url=url,
                            source=src,
                            provider="finnhub",
                            published_at=pub_dt,
                            tickers=[],
                            requires_proxy=False,
                        )
                    )
    except Exception as exc:
        logger.warning("Finnhub general news error: %s", exc)

    # 2. Round-Robin company news for <=10 top holdings of focus ETFs
    holdings = select_round_robin_holdings(focus_etfs, limit=FINNHUB_MAX_HOLDING_TICKERS)
    from_d = (target_date - timedelta(days=2)).isoformat()
    to_d = target_date.isoformat()
    for sym, parent_etfs in holdings:
        try:
            r = session.get(
                f"https://finnhub.io/api/v1/company-news?symbol={quote_plus(sym)}&from={from_d}&to={to_d}&token={api_key}",
                timeout=15,
            )
            if r.status_code != 200:
                continue
            for item in r.json()[:5]:
                title = str(item.get("headline") or "").strip()
                url = str(item.get("url") or "").strip()
                pub_dt = _parse_iso_or_rfc_time(item.get("datetime"))
                src = str(item.get("source") or "Finnhub").strip()
                if title and url.startswith(("http://", "https://")) and pub_dt is not None:
                    articles.append(
                        RawArticle(
                            title_en=title,
                            url=url,
                            source=src,
                            provider="finnhub",
                            published_at=pub_dt,
                            tickers=list(parent_etfs),
                            requires_proxy=False,
                        )
                    )
        except Exception as exc:
            logger.debug("Finnhub company-news(%s) error: %s", sym, exc)

    return articles


def _fetch_yahoo_news(tickers: list[str], session: Any) -> list[RawArticle]:
    articles: list[RawArticle] = []
    for sym in tickers:
        try:
            raw_items = yf.Ticker(sym, session=session).news
            articles.extend(_parse_yahoo_news_items(raw_items, sym))
        except Exception as exc:
            logger.debug("Yahoo news(%s) error: %s", sym, exc)
    return articles


def _fetch_cnbc_rss(session: Any) -> list[RawArticle]:
    articles: list[RawArticle] = []
    for url in CNBC_FEEDS:
        try:
            resp = session.get(url, timeout=15)
            if resp.status_code != 200:
                continue
            parsed = feedparser.parse(resp.text)
            for entry in parsed.entries[:20]:
                title = str(getattr(entry, "title", "") or "").strip()
                link = str(getattr(entry, "link", "") or "").strip()
                pub_dt = _parse_iso_or_rfc_time(
                    getattr(entry, "published", None) or getattr(entry, "updated", None)
                )
                if title and link.startswith(("http://", "https://")) and pub_dt is not None:
                    articles.append(
                        RawArticle(
                            title_en=title,
                            url=link,
                            source="CNBC",
                            provider="cnbc_rss",
                            published_at=pub_dt,
                            tickers=[],
                            requires_proxy=False,
                        )
                    )
        except Exception as exc:
            logger.warning("CNBC RSS error (%s): %s", url, exc)
    return articles


def _fetch_google_news_rss(
    focus_etfs: list[EtfConfigItem],
    session: Any,
    max_requests: int = GOOGLE_RSS_MAX_DAILY_REQS,
) -> tuple[list[RawArticle], int]:
    """Fetch Google News RSS with strict hard cap <= 8 requests/day and requires_proxy=True."""
    articles: list[RawArticle] = []
    req_count = 0
    for etf in focus_etfs[:max_requests]:
        kw = etf.news_keywords[0] if etf.news_keywords else etf.ticker
        query = f'"{etf.ticker}" OR "{kw}" when:2d'
        url = (
            f"https://news.google.com/rss/search?q={quote_plus(query)}"
            "&hl=en-US&gl=US&ceid=US:en"
        )
        req_count += 1
        try:
            resp = session.get(url, timeout=15)
            if resp.status_code != 200:
                continue
            parsed = feedparser.parse(resp.text)
            for entry in parsed.entries[:5]:
                title = str(getattr(entry, "title", "") or "").strip()
                # Google News titles often end with " - Publisher"
                source = "Google News"
                if " - " in title:
                    parts = title.rsplit(" - ", 1)
                    if len(parts[0]) >= 15 and len(parts[1]) <= 40:
                        title = parts[0].strip()
                        source = parts[1].strip()
                link = str(getattr(entry, "link", "") or "").strip()
                pub_dt = _parse_iso_or_rfc_time(
                    getattr(entry, "published", None) or getattr(entry, "updated", None)
                )
                if title and link.startswith(("http://", "https://")) and pub_dt is not None:
                    articles.append(
                        RawArticle(
                            title_en=title,
                            url=link,
                            source=source,
                            provider="google_news_rss",
                            published_at=pub_dt,
                            tickers=[etf.ticker],
                            requires_proxy=True,
                        )
                    )
        except Exception as exc:
            logger.debug("Google News RSS(%s) error: %s", etf.ticker, exc)
    return articles, req_count


def _match_etf_tickers(
    title: str,
    existing_tickers: list[str],
    all_etfs: list[EtfConfigItem],
    valid_etf_set: set[str],
) -> list[str]:
    matched: list[str] = [t for t in existing_tickers if t in valid_etf_set]
    seen = set(matched)
    upper_title = title.upper()
    lower_title = title.lower()

    for etf in all_etfs:
        if etf.ticker in seen:
            continue
        # Match explicit ETF ticker (only >=3 chars to avoid false positives on 2-letter words)
        if len(etf.ticker) >= 3 and re.search(rf"\b{re.escape(etf.ticker)}\b", upper_title):
            matched.append(etf.ticker)
            seen.add(etf.ticker)
            continue
        # Match multi-word news keyword
        for kw in etf.news_keywords:
            if len(kw) >= 5 and kw.lower() in lower_title:
                matched.append(etf.ticker)
                seen.add(etf.ticker)
                break
        if len(matched) >= 4:
            break

    return matched[:4]


def deduplicate_and_filter_news(
    *,
    raw_articles: list[RawArticle],
    all_etfs: list[EtfConfigItem],
    reference_time: datetime,
    window_hours: int = 36,
    cap: int = FINAL_NEWS_CAP,
) -> list[dict[str, Any]]:
    """Apply 36h window, fluff regex, URL canonicalization, and Jaccard >0.65 dedup."""
    if reference_time.tzinfo is None:
        reference_time = reference_time.replace(tzinfo=UTC)
    cutoff_start = reference_time - timedelta(hours=window_hours)
    cutoff_end = reference_time + timedelta(hours=3)
    valid_etf_set = {e.ticker for e in all_etfs}

    # Filter 36h window & fluff
    filtered: list[RawArticle] = []
    for art in raw_articles:
        pub = art.published_at
        if pub.tzinfo is None:
            pub = pub.replace(tzinfo=UTC)
        if not (cutoff_start <= pub <= cutoff_end):
            continue
        if is_fluff_title(art.title_en):
            continue
        filtered.append(art)

    # Sort by provider priority DESC, published_at DESC
    filtered.sort(
        key=lambda a: (
            -PROVIDER_PRIORITY[a.provider],
            -a.published_at.timestamp(),
            a.title_en,
        )
    )

    kept: list[RawArticle] = []
    seen_urls: set[str] = set()
    for art in filtered:
        canon = canonicalize_url(art.url)
        if canon in seen_urls:
            continue
        if any(title_jaccard(art.title_en, prev.title_en) > JACCARD_DEDUP_THRESHOLD for prev in kept):
            continue
        seen_urls.add(canon)
        kept.append(art)
        if len(kept) >= cap:
            break

    # Emit final NewsItem dicts (IDs N1..N20)
    output: list[dict[str, Any]] = []
    for idx, art in enumerate(kept, start=1):
        tickers = _match_etf_tickers(art.title_en, art.tickers, all_etfs, valid_etf_set)
        confidence: NewsConfidence
        if art.provider in ("finnhub", "yahoo_news", "cnbc_rss") and tickers:
            confidence = "high"
        elif tickers or art.provider in ("finnhub", "cnbc_rss"):
            confidence = "medium"
        else:
            confidence = "medium"

        output.append(
            {
                "id": f"N{idx}",
                "tickers": tickers,
                "title_zh": None,
                "title_en": art.title_en,
                "summary_zh": None,
                "confidence": confidence,
                "source": art.source,
                "provider": art.provider,
                "requires_proxy": art.requires_proxy,
                "published_at": art.published_at.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "url": canonicalize_url(art.url),
            }
        )
    return output


def fetch_news(
    *,
    config: UniverseConfig,
    focus_tickers: list[str],
    target_date: date,
    session: Any,
    finnhub_api_key: str | None = None,
    now_utc: datetime | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Collect, filter, and deduplicate daily news in Full or Zero-Key mode."""
    now = now_utc or datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)

    # Anchor 36h window: if running within 48h of target_date, use now_utc; else target_date EOD
    target_eod = datetime(target_date.year, target_date.month, target_date.day, 23, 59, 59, tzinfo=UTC)
    ref_time = now if abs((now - target_eod).total_seconds()) <= 48 * 3600 else target_eod

    all_etfs = list(config.etfs) + list(config.watchlist_extra)
    etf_by_ticker = {e.ticker: e for e in all_etfs}
    focus_etfs = [etf_by_ticker[t] for t in focus_tickers[:8] if t in etf_by_ticker]

    has_finnhub = bool(finnhub_api_key and finnhub_api_key.strip())
    raw_articles: list[RawArticle] = []

    if has_finnhub:
        raw_articles.extend(
            _fetch_finnhub_news(
                api_key=finnhub_api_key.strip(),  # type: ignore[union-attr]
                focus_etfs=focus_etfs,
                target_date=target_date,
                session=session,
            )
        )
        yahoo_targets = ["SPY"] + [e.ticker for e in focus_etfs[:6] if e.ticker != "SPY"]
        raw_articles.extend(_fetch_yahoo_news(yahoo_targets, session))
    else:
        yahoo_targets = ["SPY"] + [e.ticker for e in focus_etfs[:8] if e.ticker != "SPY"]
        raw_articles.extend(_fetch_yahoo_news(yahoo_targets, session))
        raw_articles.extend(_fetch_cnbc_rss(session))
        g_articles, _ = _fetch_google_news_rss(focus_etfs, session, max_requests=GOOGLE_RSS_MAX_DAILY_REQS)
        raw_articles.extend(g_articles)

    items = deduplicate_and_filter_news(
        raw_articles=raw_articles,
        all_etfs=all_etfs,
        reference_time=ref_time,
        window_hours=36,
        cap=FINAL_NEWS_CAP,
    )

    sources = sorted({n["provider"] for n in items})
    count = len(items)
    if count == 0:
        status = "empty"
    elif has_finnhub:
        status = "ok" if (count >= 5 and "finnhub" in sources) else "partial"
    else:
        status = "zero_key_rss" if count >= 5 else "partial"

    news_health = {
        "status": status,
        "sources": sources,
        "count": count,
    }
    return items, news_health
