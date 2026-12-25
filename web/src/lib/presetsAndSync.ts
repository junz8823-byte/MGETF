import type { EtfSnapshot, ReturnHorizon } from '../types/dashboard';
import { MAX_WATCHLIST_SIZE, RETURN_HORIZONS } from './metadata';
import {
  normalizeTickerSymbol,
  sanitizeWeights,
  type ColorConvention,
  type ThemeMode,
} from './prefsStorage';

export type WatchlistPresetId = 'core_anchors' | 'ai_tech' | 'dividend_dca' | 'macro_hedge';

export interface WatchlistPreset {
  id: WatchlistPresetId;
  nameZh: string;
  shortZh: string;
  descriptionZh: string;
  tickers: readonly string[];
  suggestedWeights: Readonly<Record<string, number>>;
}

/**
 * 4 validated starter packs checked against all 128 ETFs in config/etfs.json.
 */
export const WATCHLIST_PRESETS: readonly WatchlistPreset[] = [
  {
    id: 'core_anchors',
    nameZh: '核心大盘锚',
    shortZh: '大盘跨资产锚',
    descriptionZh: '美股四大宽基 + 长债 + 黄金 + 比特币 + 美元，一眼把握全球资金大方向',
    tickers: ['SPY', 'QQQ', 'IWM', 'DIA', 'TLT', 'GLD', 'IBIT', 'UUP'],
    suggestedWeights: {
      SPY: 30,
      QQQ: 20,
      IWM: 10,
      DIA: 10,
      TLT: 10,
      GLD: 10,
      IBIT: 5,
      UUP: 5,
    },
  },
  {
    id: 'ai_tech',
    nameZh: 'AI科技成长',
    shortZh: 'AI与算力链',
    descriptionZh: '覆盖纳指、半导体芯片、企业SaaS、AI大模型、网安、数据中心与电力电网',
    tickers: ['QQQM', 'XLK', 'SMH', 'IGV', 'AIQ', 'CIBR', 'DTCR', 'GRID'],
    suggestedWeights: {
      QQQM: 25,
      XLK: 15,
      SMH: 20,
      IGV: 10,
      AIQ: 10,
      CIBR: 8,
      DTCR: 6,
      GRID: 6,
    },
  },
  {
    id: 'dividend_dca',
    nameZh: '高股息定投',
    shortZh: '红利现金流',
    descriptionZh: '标普底仓 + 红利100 + 股息增长 + 备兑月派息 + 自由现金流 + 护城河 + 美元现金',
    tickers: ['VOO', 'SCHD', 'VIG', 'JEPI', 'JEPQ', 'COWZ', 'MOAT', 'SGOV'],
    suggestedWeights: {
      VOO: 25,
      SCHD: 20,
      VIG: 15,
      JEPI: 10,
      JEPQ: 10,
      COWZ: 8,
      MOAT: 7,
      SGOV: 5,
    },
  },
  {
    id: 'macro_hedge',
    nameZh: '跨资产避险',
    shortZh: '全天候避险',
    descriptionZh: '金银贵金属 + 短中长美债与抗通胀债 + 综合大宗商品 + 美元与日元套息锚',
    tickers: ['GLD', 'SLV', 'SGOV', 'IEF', 'TLT', 'TIP', 'PDBC', 'UUP', 'FXY'],
    suggestedWeights: {
      GLD: 20,
      SLV: 5,
      SGOV: 20,
      IEF: 15,
      TLT: 10,
      TIP: 10,
      PDBC: 10,
      UUP: 5,
      FXY: 5,
    },
  },
];

export const WATCHLIST_PRESET_MAP: Record<WatchlistPresetId, WatchlistPreset> =
  WATCHLIST_PRESETS.reduce(
    (acc, preset) => {
      acc[preset.id] = preset;
      return acc;
    },
    {} as Record<WatchlistPresetId, WatchlistPreset>,
  );

export type PortfolioAssetClass = 'equity' | 'bond' | 'commodity_fx' | 'crypto';

export interface PortfolioExposureBucket {
  id: PortfolioAssetClass;
  labelZh: string;
  shortZh: string;
  /** Strictly TradingView Pro chromatic palette (Emerald / TV Blue / Amber / Cyan — NO purple!) */
  color: string;
  count: number;
  rawPct: number;
  intPct: number;
  tickers: string[];
}

export interface PortfolioExposureSummary {
  totalItems: number;
  useCustomWeights: boolean;
  totalInputWeight: number;
  buckets: PortfolioExposureBucket[];
  byClass: Record<PortfolioAssetClass, PortfolioExposureBucket>;
  normalizedItemPct: Record<string, number>;
  weightedReturns: Record<ReturnHorizon, number | null>;
}

const ASSET_BUCKET_META: ReadonlyArray<{
  id: PortfolioAssetClass;
  labelZh: string;
  shortZh: string;
  color: string;
}> = [
  { id: 'equity', labelZh: '权益股票', shortZh: '权益', color: '#089981' },
  { id: 'bond', labelZh: '债券利率', shortZh: '债券', color: '#2962FF' },
  { id: 'commodity_fx', labelZh: '商品外汇', shortZh: '商品外汇', color: '#F59E0B' },
  { id: 'crypto', labelZh: '数字资产', shortZh: '数字资产', color: '#00BCD4' },
];

export function classifyEtfAssetClass(etf: EtfSnapshot): PortfolioAssetClass {
  if (etf.category === 'fixed_income') return 'bond';
  if (etf.category === 'commodities_fx') return 'commodity_fx';
  if (
    etf.flags.includes('crypto_spot') ||
    etf.flags.includes('crypto_equity') ||
    etf.ticker === 'IBIT' ||
    etf.ticker === 'ETHA' ||
    etf.ticker === 'BLOK'
  ) {
    return 'crypto';
  }
  return 'equity';
}

/**
 * Computes portfolio asset-class breakdown (Largest-Remainder 100% integer percentages)
 * and weighted multi-horizon returns (`1d/5d/1m/3m/ytd/1y`).
 */
export function computePortfolioExposure(
  items: EtfSnapshot[],
  weights: Record<string, number>,
): PortfolioExposureSummary {
  const counts: Record<PortfolioAssetClass, number> = {
    equity: 0,
    bond: 0,
    commodity_fx: 0,
    crypto: 0,
  };
  const tickersByClass: Record<PortfolioAssetClass, string[]> = {
    equity: [],
    bond: [],
    commodity_fx: [],
    crypto: [],
  };
  const weightSums: Record<PortfolioAssetClass, number> = {
    equity: 0,
    bond: 0,
    commodity_fx: 0,
    crypto: 0,
  };

  let totalInputWeight = 0;
  const itemRawWeight = new Map<string, number>();

  for (const etf of items) {
    const raw = Number(weights[etf.ticker]);
    const cleanW = Number.isFinite(raw) && raw > 0 ? raw : 0;
    itemRawWeight.set(etf.ticker, cleanW);
    totalInputWeight += cleanW;

    const cls = classifyEtfAssetClass(etf);
    counts[cls] += 1;
    tickersByClass[cls].push(etf.ticker);
    weightSums[cls] += cleanW;
  }

  const useCustomWeights = totalInputWeight > 0;
  const denom = useCustomWeights ? totalInputWeight : Math.max(1, items.length);

  const normalizedItemPct: Record<string, number> = {};
  for (const etf of items) {
    const share = useCustomWeights
      ? (itemRawWeight.get(etf.ticker) ?? 0) / denom
      : 1 / denom;
    normalizedItemPct[etf.ticker] = Math.round(share * 10000) / 100;
  }

  const rawPcts = ASSET_BUCKET_META.map((meta) => {
    if (items.length === 0) return 0;
    const val = useCustomWeights ? weightSums[meta.id] : counts[meta.id];
    return (val / denom) * 100;
  });

  // Largest-Remainder Method guarantees integer percentages sum to exactly 100%
  const floors = rawPcts.map((p) => Math.floor(p));
  let remainder = items.length > 0 ? 100 - floors.reduce((a, b) => a + b, 0) : 0;
  rawPcts
    .map((p, idx) => ({ idx, frac: p - (floors[idx] ?? 0) }))
    .sort((a, b) => b.frac - a.frac)
    .forEach((entry) => {
      if (remainder > 0) {
        floors[entry.idx] = (floors[entry.idx] ?? 0) + 1;
        remainder -= 1;
      }
    });

  const buckets: PortfolioExposureBucket[] = ASSET_BUCKET_META.map((meta, idx) => ({
    id: meta.id,
    labelZh: meta.labelZh,
    shortZh: meta.shortZh,
    color: meta.color,
    count: counts[meta.id],
    rawPct: Math.round((rawPcts[idx] ?? 0) * 100) / 100,
    intPct: floors[idx] ?? 0,
    tickers: tickersByClass[meta.id],
  }));

  const byClass = buckets.reduce(
    (acc, b) => {
      acc[b.id] = b;
      return acc;
    },
    {} as Record<PortfolioAssetClass, PortfolioExposureBucket>,
  );

  const weightedReturns = {} as Record<ReturnHorizon, number | null>;
  for (const h of RETURN_HORIZONS) {
    const horizon = h.id;
    if (items.length === 0) {
      weightedReturns[horizon] = null;
      continue;
    }

    let weightedSum = 0;
    let validShareSum = 0;
    for (const etf of items) {
      const share = useCustomWeights
        ? (itemRawWeight.get(etf.ticker) ?? 0) / denom
        : 1 / denom;
      if (share <= 0) continue;
      const r = etf.ret[horizon];
      if (r !== null && r !== undefined && Number.isFinite(r)) {
        weightedSum += share * r;
        validShareSum += share;
      }
    }

    weightedReturns[horizon] =
      validShareSum > 0 ? Math.round((weightedSum / validShareSum) * 100) / 100 : null;
  }

  return {
    totalItems: items.length,
    useCustomWeights,
    totalInputWeight: Math.round(totalInputWeight * 100) / 100,
    buckets,
    byClass,
    normalizedItemPct,
    weightedReturns,
  };
}

export interface SyncPayload {
  v: 1;
  watchlist: string[];
  weights: Record<string, number>;
  colorConvention: ColorConvention;
  theme: ThemeMode;
}

interface CompactSyncWire {
  v: 1;
  w: string[];
  p?: Record<string, number>;
  c?: ColorConvention;
  t?: ThemeMode;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(token: string): Uint8Array {
  const normalized = token.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encodes watchlist, target weights, theme, and US/CN color convention into a compact
 * URL-safe Base64 token optimized for low-density offline SVG QR codes.
 */
export function encodeSyncPayload(payload: Omit<SyncPayload, 'v'> | SyncPayload): string {
  const seen = new Set<string>();
  const watchlist: string[] = [];
  for (const raw of payload.watchlist) {
    const t = normalizeTickerSymbol(raw);
    if (t && !seen.has(t)) {
      seen.add(t);
      watchlist.push(t);
      if (watchlist.length >= MAX_WATCHLIST_SIZE) break;
    }
  }

  const cleanWeights = sanitizeWeights(payload.weights, new Set(watchlist));
  const wire: CompactSyncWire = {
    v: 1,
    w: watchlist,
    c: payload.colorConvention === 'cn' ? 'cn' : 'us',
    t: payload.theme === 'light' ? 'light' : 'dark',
  };
  if (Object.keys(cleanWeights).length > 0) {
    wire.p = cleanWeights;
  }

  const json = JSON.stringify(wire);
  return bytesToBase64Url(new TextEncoder().encode(json));
}

/**
 * Decodes either a raw `?sync=` Base64URL token or a full share URL back into a validated `SyncPayload`.
 * Returns `null` if invalid or empty.
 */
export function decodeSyncPayload(
  tokenOrUrl: string,
  validTickers?: Set<string> | null,
): SyncPayload | null {
  const rawInput = tokenOrUrl.trim();
  if (!rawInput) return null;

  let token = rawInput;
  if (rawInput.includes('sync=')) {
    try {
      const url = rawInput.startsWith('http')
        ? new URL(rawInput)
        : new URL(rawInput, 'https://mgetf.local');
      token = url.searchParams.get('sync') ?? rawInput;
    } catch {
      const match = /[?&]sync=([^&#]+)/.exec(rawInput);
      if (match?.[1]) {
        token = decodeURIComponent(match[1]);
      }
    }
  }

  try {
    const bytes = base64UrlToBytes(token);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const rawList = Array.isArray(parsed.w)
      ? parsed.w
      : Array.isArray(parsed.watchlist)
        ? parsed.watchlist
        : null;
    if (!rawList) return null;

    const seen = new Set<string>();
    const watchlist: string[] = [];
    for (const item of rawList) {
      const t = normalizeTickerSymbol(item);
      if (!t || seen.has(t)) continue;
      if (validTickers && validTickers.size > 0 && !validTickers.has(t)) continue;
      seen.add(t);
      watchlist.push(t);
      if (watchlist.length >= MAX_WATCHLIST_SIZE) break;
    }

    if (watchlist.length === 0) return null;

    const rawWeights = parsed.p ?? parsed.weights;
    const weights = sanitizeWeights(rawWeights, new Set(watchlist));
    const rawConv = parsed.c ?? parsed.colorConvention;
    const rawTheme = parsed.t ?? parsed.theme;

    return {
      v: 1,
      watchlist,
      weights,
      colorConvention: rawConv === 'cn' ? 'cn' : 'us',
      theme: rawTheme === 'light' ? 'light' : 'dark',
    };
  } catch {
    return null;
  }
}

export function buildSyncShareUrl(
  payload: Omit<SyncPayload, 'v'> | SyncPayload,
  baseUrl?: string,
): string {
  const token = encodeSyncPayload(payload);
  const originHref =
    baseUrl ?? (typeof window !== 'undefined' ? window.location.href : 'https://localhost/');
  const url = new URL(originHref);
  url.search = '';
  url.hash = '';
  url.searchParams.set('sync', token);
  return url.toString();
}

/**
 * Verified primary US exchange mapping for all 128 ETFs in config/etfs.json on TradingView.
 * - Nasdaq-listed ETFs -> `NASDAQ:`
 * - Cboe BZX-listed ETFs -> `CBOE:`
 * - NYSE Arca-listed ETFs -> `AMEX:`
 */
export const ETF_TV_EXCHANGE_MAP: Readonly<Record<string, 'NASDAQ' | 'CBOE' | 'AMEX'>> = {
  // L1: us_broad (13)
  SPY: 'AMEX',
  QQQ: 'NASDAQ',
  DIA: 'AMEX',
  XLG: 'AMEX',
  RSP: 'AMEX',
  QQQE: 'NASDAQ',
  IJH: 'AMEX',
  IWM: 'AMEX',
  IJR: 'AMEX',
  IWC: 'AMEX',
  VOO: 'AMEX',
  QQQM: 'NASDAQ',
  VTI: 'AMEX',

  // L2: us_sectors (11)
  XLK: 'AMEX',
  XLF: 'AMEX',
  XLV: 'AMEX',
  XLE: 'AMEX',
  XLY: 'AMEX',
  XLP: 'AMEX',
  XLI: 'AMEX',
  XLB: 'AMEX',
  XLU: 'AMEX',
  XLRE: 'AMEX',
  XLC: 'AMEX',

  // L3: factors_dividend (15)
  VUG: 'AMEX',
  VTV: 'AMEX',
  IWO: 'AMEX',
  IWN: 'AMEX',
  MTUM: 'CBOE',
  QUAL: 'CBOE',
  USMV: 'CBOE',
  SPHB: 'AMEX',
  SCHD: 'AMEX',
  VIG: 'AMEX',
  COWZ: 'CBOE',
  MOAT: 'CBOE',
  JEPI: 'AMEX',
  JEPQ: 'NASDAQ',
  AVUV: 'AMEX',

  // L4: fixed_income (16)
  SGOV: 'AMEX',
  SHY: 'NASDAQ',
  JAAA: 'AMEX',
  IEF: 'NASDAQ',
  TLT: 'NASDAQ',
  EDV: 'AMEX',
  TIP: 'AMEX',
  AGG: 'AMEX',
  LQD: 'AMEX',
  HYG: 'AMEX',
  BKLN: 'AMEX',
  MBB: 'NASDAQ',
  PFF: 'AMEX',
  EMB: 'NASDAQ',
  BWX: 'AMEX',
  BND: 'NASDAQ',

  // L5: commodities_fx (15)
  GLD: 'AMEX',
  SLV: 'AMEX',
  PPLT: 'AMEX',
  GDX: 'AMEX',
  SIL: 'AMEX',
  PDBC: 'NASDAQ',
  USO: 'AMEX',
  FCG: 'AMEX',
  COPX: 'AMEX',
  URA: 'AMEX',
  DBA: 'AMEX',
  REMX: 'AMEX',
  UUP: 'AMEX',
  FXE: 'AMEX',
  FXY: 'AMEX',

  // L6: global_intl (20)
  EFA: 'AMEX',
  EEM: 'AMEX',
  VGK: 'AMEX',
  EWJ: 'AMEX',
  EWG: 'AMEX',
  EWU: 'AMEX',
  EWL: 'AMEX',
  EWC: 'AMEX',
  EWA: 'AMEX',
  FXI: 'AMEX',
  KWEB: 'AMEX',
  ASHR: 'AMEX',
  EWT: 'AMEX',
  EWY: 'AMEX',
  INDA: 'CBOE',
  EWZ: 'AMEX',
  EWW: 'AMEX',
  KSA: 'AMEX',
  VT: 'AMEX',
  VXUS: 'NASDAQ',

  // L7: us_subsectors (21)
  SMH: 'NASDAQ',
  IGV: 'CBOE',
  FDN: 'AMEX',
  KRE: 'AMEX',
  IAI: 'AMEX',
  KIE: 'AMEX',
  XBI: 'AMEX',
  IHI: 'AMEX',
  PPH: 'NASDAQ',
  ITA: 'CBOE',
  IYT: 'CBOE',
  PAVE: 'CBOE',
  XHB: 'AMEX',
  XRT: 'AMEX',
  JETS: 'AMEX',
  XOP: 'AMEX',
  OIH: 'AMEX',
  XME: 'AMEX',
  MOO: 'AMEX',
  AMLP: 'AMEX',
  SOXX: 'NASDAQ',

  // L8: themes_crypto (17)
  AIQ: 'NASDAQ',
  BOTZ: 'NASDAQ',
  SKYY: 'NASDAQ',
  CIBR: 'NASDAQ',
  QTUM: 'NASDAQ',
  DTCR: 'NASDAQ',
  GRID: 'NASDAQ',
  TAN: 'AMEX',
  ICLN: 'NASDAQ',
  LIT: 'AMEX',
  DRIV: 'NASDAQ',
  ARKF: 'CBOE',
  ARKK: 'CBOE',
  ARKX: 'CBOE',
  IBIT: 'NASDAQ',
  ETHA: 'NASDAQ',
  BLOK: 'AMEX',
};

/**
 * Resolves an ETF ticker into its official TradingView `EXCHANGE:SYMBOL` identifier.
 */
export function resolveTradingViewSymbol(ticker: string): string {
  const cleaned = ticker.trim().toUpperCase();
  if (!cleaned) return 'AMEX:SPY';
  if (cleaned.includes(':')) return cleaned;
  const exchange = ETF_TV_EXCHANGE_MAP[cleaned] ?? 'AMEX';
  return `${exchange}:${cleaned}`;
}
