// @ts-nocheck
/* MGETF v4.0 Modular Soft-Light Production Dashboard (Live Data Hydration) */

const DATA_BASE = `${(import.meta.env.BASE_URL || './').replace(/\/+$/, '')}/data/`;

const SHELL_HTML = `  <div class="app-shell">
    <!-- ==================== MODULAR CARD SIDEBAR (Clean · Zero Brand Clutter) ==================== -->
    <aside class="side-rail" aria-label="主导航">
      <!-- Module 0: Pure Close Date Card (Optimized Tabular Numerals) -->
      <div class="rail-date-card" title="最新美股收盘快照日期">
        <span class="rail-date-left">
          <span class="status-dot"></span>
          <span class="rail-date-num mono-num" id="sideCloseDate">2026-12-18</span>
        </span>
        <span class="rail-date-tag" id="sideCloseTag">收盘</span>
      </div>

      <!-- Module 1: Quick Search Card -->
      <button type="button" class="rail-search-btn" id="railSearchBtn" aria-label="全局检索 ETF">
        <span style="display:flex;align-items:center;gap:7px;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#64748B" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          搜 128 只 ETF...
        </span>
        <span class="kbd-hint">Ctrl K</span>
      </button>


      <!-- Module 3: Modular Navigation Cards (Rich Duotone Icons · Image 4 Style) -->
      <div class="rail-section-label">
        <span>功能模块</span>
        <span class="mono-num" style="font-size:10px;opacity:0.8;">5 视图</span>
      </div>
      <nav class="rail-nav" id="railNav">
        <button type="button" class="rail-nav-btn active" data-tab="overview">
          <span class="rail-nav-left">
            <span class="icon-tile tone-blue" aria-hidden="true">
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                <rect x="3" y="3" width="8" height="9.5" rx="2.5" fill="currentColor"/>
                <rect x="13" y="3" width="8" height="5.5" rx="2" fill="currentColor" opacity="0.55"/>
                <rect x="13" y="10.5" width="8" height="10.5" rx="2.5" fill="currentColor"/>
                <rect x="3" y="14.5" width="8" height="6.5" rx="2" fill="currentColor" opacity="0.55"/>
              </svg>
            </span>
            <span class="rail-nav-text">
              <span class="rail-nav-title">总览台</span>
              <span class="rail-nav-sub">情绪评分与核心锚</span>
            </span>
          </span>
          <span class="rail-badge mono-num">+3/5</span>
        </button>

        <button type="button" class="rail-nav-btn" data-tab="rotation">
          <span class="rail-nav-left">
            <span class="icon-tile tone-emerald" aria-hidden="true">
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9.5" fill="currentColor" opacity="0.32"/>
                <path d="M16.8 7.2 14.1 14.1l-6.9 2.7L9.9 9.9l6.9-2.7Z" fill="currentColor"/>
                <circle cx="12" cy="12" r="1.8" fill="#059669"/>
              </svg>
            </span>
            <span class="rail-nav-text">
              <span class="rail-nav-title">轮动雷达</span>
              <span class="rail-nav-sub">极坐标罗盘与象限栈</span>
            </span>
          </span>
          <span class="rail-badge mono-num">11类</span>
        </button>

        <button type="button" class="rail-nav-btn" data-tab="holdings">
          <span class="rail-nav-left">
            <span class="icon-tile tone-amber" aria-hidden="true">
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                <path d="M12 3.2 14.7 8.7l6.1.88-4.4 4.28 1.04 6.04L12 17.05 6.56 19.9l1.04-6.04-4.4-4.28 6.1-.88L12 3.2Z" fill="currentColor"/>
              </svg>
            </span>
            <span class="rail-nav-text">
              <span class="rail-nav-title">持仓自选</span>
              <span class="rail-nav-sub">组合暴露与收益对比</span>
            </span>
          </span>
          <span class="rail-badge mono-num" id="railWatchCount">6</span>
        </button>

        <button type="button" class="rail-nav-btn" data-tab="valuation">
          <span class="rail-nav-left">
            <span class="icon-tile tone-violet" aria-hidden="true">
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                <rect x="3" y="4" width="18" height="4.5" rx="2" fill="currentColor"/>
                <path d="M5.5 9h13l-4.5 5.4v5.2l-4 1.8v-7L5.5 9Z" fill="currentColor" opacity="0.65"/>
              </svg>
            </span>
            <span class="rail-nav-text">
              <span class="rail-nav-title">定投估值</span>
              <span class="rail-nav-sub">52W 水位与黄金坑</span>
            </span>
          </span>
          <span class="rail-badge mono-num">128</span>
        </button>

        <button type="button" class="rail-nav-btn" data-tab="macro">
          <span class="rail-nav-left">
            <span class="icon-tile tone-cyan" aria-hidden="true">
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9.2" fill="currentColor" opacity="0.30"/>
                <path d="M4.2 9.5h15.6M4.2 14.5h15.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                <ellipse cx="12" cy="12" rx="4.2" ry="9" stroke="currentColor" stroke-width="2"/>
              </svg>
            </span>
            <span class="rail-nav-text">
              <span class="rail-nav-title">宏观资讯</span>
              <span class="rail-nav-sub">FRED 利率与资金流</span>
            </span>
          </span>
          <span class="rail-badge mono-num">7+20</span>
        </button>
      </nav>

      <!-- Module 3.5: Today Market Pulse Quick Card (Fills sidebar naturally) -->
      <div class="rail-pulse-card" aria-label="今日盘面速览">
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:700;color:var(--text-primary);">
          <span>今日盘面速览</span>
          <span class="mono-num" style="font-size:10.5px;color:var(--text-muted);">12-18</span>
        </div>
        <div class="rail-pulse-row" data-rail-jump="macro" title="跳转宏观资讯">
          <span style="color:var(--text-secondary);">VIX 恐慌锚</span>
          <span class="mono-num dir-up" style="font-weight:700;">17.39 · -14.7%</span>
        </div>
        <div class="rail-pulse-row" data-rail-etf="XLC" title="点击查看 XLC 详情">
          <span style="color:var(--text-secondary);">行业领涨</span>
          <span class="mono-num dir-up" style="font-weight:700;">XLC +2.58%</span>
        </div>
        <div class="rail-pulse-row" data-rail-etf="GRID" title="点击查看 GRID 详情">
          <span style="color:var(--text-secondary);">放量异动</span>
          <span class="mono-num" style="font-weight:700;color:#0891B2;">GRID 8.16x</span>
        </div>
      </div>

      <!-- Module 4: Compact Collapsible Data Engine Status Bar -->
      <div class="health-card" id="healthCard" aria-label="数据源健康监控">
        <button type="button" class="health-toggle-btn" id="healthToggleBtn" aria-expanded="false">
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <span>6 源数据健康</span>
          </span>
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <span style="display:inline-flex;align-items:center;gap:4px;color:#1A240B;background:#DDF757;padding:2px 7px;border-radius:99px;font-size:10.5px;font-weight:800;">
              <span class="status-dot" style="background:#059669;"></span>全绿同步
            </span>
            <span class="health-chevron" aria-hidden="true">▾</span>
          </span>
        </button>
        <div class="health-grid">
          <div class="health-item"><span class="health-led"></span>行情 128+3</div>
          <div class="health-item"><span class="health-led"></span>FRED 7/7</div>
          <div class="health-item"><span class="health-led"></span>ICI 周流</div>
          <div class="health-item"><span class="health-led"></span>Farside</div>
          <div class="health-item"><span class="health-led"></span>快讯 20</div>
          <div class="health-item"><span class="health-led"></span>AI 3.5</div>
        </div>
      </div>
    </aside>

    <!-- ==================== MAIN CONTENT COLUMN ==================== -->
    <div class="main-wrap">
      <header class="hud-topbar">
        <div class="topbar-left">
          <span class="mobile-logo-badge" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16.5 9.5 11 13.5 14.5 20 7.5"/><path d="M15.5 7.5H20V12"/></svg>
          </span>
          <span class="rail-date-left" style="gap:7px;">
            <span class="status-dot"></span>
            <span class="mono-num" id="mobCloseDate" style="font-size:15px;font-weight:800;letter-spacing:0.02em;color:var(--text-primary);">2026-12-18</span>
          </span>
          <span class="rail-date-tag" id="mobCloseTag">收盘</span>
        </div>

        <div class="topbar-controls">
          <!-- Mobile-only quick actions (desktop uses left sidebar) -->
          <button type="button" class="btn-ghost show-on-mobile" id="topbarSearchBtn" aria-label="搜索标的">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <span>检索</span>
          </button>
        </div>
      </header>

      <main class="content-area" id="mainViewport" aria-live="polite"></main>
    </div>

    <!-- ==================== MOBILE BOTTOM 5-TAB BAR ==================== -->
    <nav class="mobile-bottom-nav" id="mobileNav" aria-label="移动端主导航">
      <button type="button" class="mob-tab-btn active" data-tab="overview">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>
        <span>总览</span>
      </button>
      <button type="button" class="mob-tab-btn" data-tab="rotation">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
        <span>轮动</span>
      </button>
      <button type="button" class="mob-tab-btn" data-tab="holdings">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
        <span>持仓</span>
      </button>
      <button type="button" class="mob-tab-btn" data-tab="valuation">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h16l-6 7v6l-4 2v-8L4 5z"/></svg>
        <span>估值</span>
      </button>
      <button type="button" class="mob-tab-btn" data-tab="macro">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/></svg>
        <span>宏观</span>
      </button>
    </nav>
  </div>

  <!-- ==================== GLOBAL DRAWER & MODALS ==================== -->
  <div class="drawer-backdrop" id="etfDrawer" role="dialog" aria-modal="true" aria-label="ETF 深度详情">
    <div class="drawer-panel" id="etfDrawerPanel"></div>
  </div>
  <div class="modal-backdrop" id="searchModal" role="dialog" aria-modal="true" aria-label="全局标的检索">
    <div class="modal-panel" id="searchModalPanel"></div>
  </div>
`;

export function mountV4App(rootEl: HTMLElement): void {
  rootEl.innerHTML = SHELL_HTML;
  const vpInit = document.getElementById('mainViewport');
  if (vpInit) {
    vpInit.innerHTML = `<div class="v4-loading"><div class="v4-spinner"></div><div>正在同步最新美股 128 只 ETF 实时快照...</div></div>`;
  }

  let SNAPSHOT: any = null;
  let HISTORY: any = { dates: [], series: {} };
  let BUILD_HASH = '';

    // =========================================================================
    // EMBEDDED REAL 2026-12-18 SNAPSHOT & 90D HISTORY (ZERO EXTERNAL REQUESTS)
    // =========================================================================

    let ETF_MAP = new Map();

    const CATEGORY_META = {
      us_broad: { name: '美股宽基与广度', short: '美股宽基', layer: 'L1', tone: 'tone-blue', tint: 'tint-blue' },
      us_sectors: { name: '11大一级行业', short: '一级行业', layer: 'L2', tone: 'tone-emerald', tint: 'tint-emerald' },
      factors_dividend: { name: '风格因子与红利', short: '风格红利', layer: 'L3', tone: 'tone-amber', tint: 'tint-amber' },
      fixed_income: { name: '债券利率与信用', short: '债券利率', layer: 'L4', tone: 'tone-violet', tint: 'tint-violet' },
      commodities_fx: { name: '大宗商品与外汇', short: '商品外汇', layer: 'L5', tone: 'tone-amber', tint: 'tint-amber' },
      global_intl: { name: '全球非美与国别', short: '全球非美', layer: 'L6', tone: 'tone-cyan', tint: 'tint-cyan' },
      us_subsectors: { name: '美股核心二级行业', short: '二级行业', layer: 'L7', tone: 'tone-violet', tint: 'tint-violet' },
      themes_crypto: { name: '前沿主题与数字资产', short: '前沿主题', layer: 'L8', tone: 'tone-rose', tint: 'tint-rose' }
    };

    const RRG_GROUPS = [
      { id: 'sectors', name: '11大行业' },
      { id: 'style_breadth', name: '风格广度' },
      { id: 'macro_assets', name: '宏观大类' },
      { id: 'global_intl', name: '全球非美' },
      { id: 'us_subsectors', name: '二级行业' },
      { id: 'themes_crypto', name: '前沿主题' }
    ];

    const QUAD_META = {
      leading:   { label: '领涨', en: 'Leading',   cssVar: 'var(--quad-leading)',   softBg: '#ECFDF5', border: '#A7F3D0', desc: '强于基准且动能向上' },
      improving: { label: '改善', en: 'Improving', cssVar: 'var(--quad-improving)', softBg: '#EFF6FF', border: '#BFDBFE', desc: '弱于基准但动能回升' },
      weakening: { label: '转弱', en: 'Weakening', cssVar: 'var(--quad-weakening)', softBg: '#FFFBEB', border: '#FDE68A', desc: '仍强于基准但动能回落' },
      lagging:   { label: '落后', en: 'Lagging',   cssVar: 'var(--quad-lagging)',   softBg: '#FEF2F2', border: '#FECACA', desc: '弱于基准且动能承压' }
    };

    const PAL = {
      green:  '#059669',
      blue:   '#2563EB',
      amber:  '#D97706',
      red:    '#DC2626',
      muted:  '#64748B',
      text:   '#1E293B',
      pillBg: '#FFFFFF',
      axis:   '#CBD5E1',
      ring:   '#DBEAFE',
      quad: {
        leading:   '#059669',
        improving: '#2563EB',
        weakening: '#D97706',
        lagging:   '#DC2626'
      }
    };

    const MACRO_DESCS = {
      dgs10: '全球无风险利率核心定价锚',
      dgs2: '美联储政策利率路径敏感锚',
      t10y2y: '经典衰退周期与陡峭化监测指标',
      dfii10: '成长股估值与黄金定价核心折现锚',
      t10yie: '债券市场隐含长期通胀预期',
      hy_oas: '企业信用风险溢价，衡量债市风险偏好',
      nfci: '芝加哥联储金融条件；负值代表宽松'
    };

    const VOL_ACTION_META = {
      breakout_buy: { label: '放量强攻', cls: 'pill-up' },
      fade_high:    { label: '冲高回落', cls: 'pill-amber' },
      heavy_sell:   { label: '放量下杀', cls: 'pill-down' },
      dip_absorb:   { label: '探底承接', cls: 'pill-blue' },
      neutral:      { label: '量价中性', cls: 'pill-neutral' }
    };

    const TAB_TITLES = {
      overview: '盘面总览',
      rotation: '轮动雷达与异动',
      holdings: '持仓与自选工作台',
      valuation: '定投估值筛选池',
      macro: '宏观利率与资金流'
    };

    // Reusable Image-2 style bold 40x40 solid-gradient section icon tiles
    function secIcon(tone, svgInner) {
      return `<span class="icon-tile-sm ${tone}" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${svgInner}</svg></span>`;
    }

    function loadWatchlist() {
      const def = ['VOO', 'QQQM', 'SCHD', 'SMH', 'GLD', 'TLT'];
      try {
        const raw = localStorage.getItem('mgetf_v4_proto_watchlist');
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr) && arr.length > 0) return arr.filter(t => ETF_MAP.has(t));
        }
      } catch (e) {}
      return def;
    }
    function saveWatchlist(list) {
      try { localStorage.setItem('mgetf_v4_proto_watchlist', JSON.stringify(list)); } catch (e) {}
    }
    function loadWeights() {
      try {
        const raw = localStorage.getItem('mgetf_v4_proto_weights');
        if (raw) {
          const obj = JSON.parse(raw);
          if (obj && typeof obj === 'object') return obj;
        }
      } catch (e) {}
      return {};
    }
    function saveWeights(map) {
      try { localStorage.setItem('mgetf_v4_proto_weights', JSON.stringify(map)); } catch (e) {}
    }

    const state = {
      tab: 'overview',
      convention: 'us',
      quadWitchingOpen: false,
      highlightedCoreTicker: null,
      rotGroup: 'sectors',
      rotScheme: 'A',
      rotQuadFilter: 'all',
      rotFocusTicker: null,
      rotHoverTicker: null,
      heatHorizon: '1d',
      anomalyFilter: 'all',
      watchlist: loadWatchlist(),
      weights: loadWeights(),
      holdingsHorizon: '1m',
      holdingsPickerOpen: false,
      holdingsPickerQuery: '',
      valPreset: 'all',
      valCategory: 'all',
      valQuery: '',
      valSortKey: 'dd_52w',
      valSortAsc: true,
      valLimit: 20,
      newsOnlyLinked: false,
      drawerTicker: null,
      drawerHorizon: '1Y',
      drawerShowMa200: true
    };

    function esc(str) {
      return String(str ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
    }
    function fmtPct(v, showPlus = true) {
      if (v === null || v === undefined || Number.isNaN(v)) return '--';
      const sign = v > 0 && showPlus ? '+' : '';
      return sign + v.toFixed(2) + '%';
    }
    function fmtPrice(v) {
      if (v === null || v === undefined) return '--';
      return '$' + v.toFixed(2);
    }
    function fmtDollarVol(v) {
      if (!v) return '--';
      if (v >= 1e9) return '$' + (v / 1e9).toFixed(1) + 'B';
      if (v >= 1e6) return '$' + (v / 1e6).toFixed(0) + 'M';
      return '$' + v.toFixed(0);
    }
    function dirClass(v) {
      if (v === null || v === undefined || v === 0) return 'dir-neutral';
      return v > 0 ? 'dir-up' : 'dir-down';
    }
    function dirPillClass(v) {
      if (v === null || v === undefined || v === 0) return 'pill-neutral';
      return v > 0 ? 'pill-up' : 'pill-down';
    }
    function dirColorHex(v) {
      if (v === 0 || v === null || v === undefined) return '#64748B';
      const isUp = v > 0;
      if (state.convention === 'us') return isUp ? '#15803D' : '#DC2626';
      return isUp ? '#DC2626' : '#15803D';
    }

    function getSparklineSvg(closes, ret1d, uid, height = 52) {
      if (!closes || closes.length < 2) return '';
      const w = 220, h = height, pad = 4;
      const min = Math.min(...closes);
      const max = Math.max(...closes);
      const span = max - min || 1;
      const pts = closes.map((val, i) => [
        (i / (closes.length - 1)) * w,
        h - pad - ((val - min) / span) * (h - pad * 2)
      ]);
      const lineD = pts.map((p, i) => (i === 0 ? 'M' : 'L') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
      const areaD = lineD + ` L${w},${h} L0,${h} Z`;
      const stroke = dirColorHex(ret1d);
      const last = pts[pts.length - 1];
      return `
        <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="width:100%;height:${height}px;display:block;" aria-hidden="true">
          <defs>
            <linearGradient id="sg-${uid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${stroke}" stop-opacity="0.18"/>
              <stop offset="100%" stop-color="${stroke}" stop-opacity="0.01"/>
            </linearGradient>
          </defs>
          <path d="${areaD}" fill="url(#sg-${uid})" />
          <path d="${lineD}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2" fill="${stroke}" stroke="#FFFFFF" stroke-width="1.2" />
        </svg>
      `;
    }

    // =========================================================================
    // VIEW 1: OVERVIEW (Soft Pastel Score Card + Modular Bento)
    // =========================================================================
    function renderOverview() {
      const reg = SNAPSHOT.market_regime;
      const score = reg.score;
      const total = score.total;
      const arcPct = Math.max(0, Math.min(1, (total + 5) / 10)); // 0.8
      // Semicircle path length for r=56 is pi*56 = 175.9
      const semiLen = 175.9;
      const semiOff = semiLen * (1 - arcPct);

      const factors = [
        { key: 'spy', label: '标普动能', val: score.spy, hint: 'SPY 趋势向上' },
        { key: 'qqq_vs_xlp', label: '进攻/防御', val: score.qqq_vs_xlp, hint: 'QQQ vs XLP 持平' },
        { key: 'iwm', label: '小盘广度', val: score.iwm, hint: 'IWM 风险扩散' },
        { key: 'vix', label: '波动率', val: score.vix, hint: 'VIX 回落 -14.7%' },
        { key: 'hyg_vs_ief', label: '信用利差', val: score.hyg_vs_ief, hint: 'HYG vs IEF 中性' }
      ];

      const tagLabels = { regime: '市场状态', sector: '板块轮动', anomaly: '异动警示', risk: '风险提示' };
      const coreTickers = ['SPY', 'QQQ', 'IWM', 'TLT', 'GLD', 'IBIT'];
      const vix = reg.indices.find(i => i.ticker === '^VIX');
      const tnx = reg.indices.find(i => i.ticker === '^TNX');
      const irx = reg.indices.find(i => i.ticker === '^IRX');

      const sectors = SNAPSHOT.etfs.filter(e => e.rrg_group === 'sectors');
      const qCounts = { leading: 0, improving: 0, weakening: 0, lagging: 0 };
      sectors.forEach(s => { if (s.rrg?.quadrant) qCounts[s.rrg.quadrant]++; });

      const topAnom = SNAPSHOT.etfs
        .filter(e => !e.flags.includes('ultra_low_vol_cash'))
        .slice()
        .sort((a, b) => b.volume_flow.rvol - a.volume_flow.rvol)
        .slice(0, 6);

      const sortedNews = SNAPSHOT.news.slice().sort((a, b) => (b.tickers.length > 0 ? 1 : 0) - (a.tickers.length > 0 ? 1 : 0)).slice(0, 5);

      return `
        <!-- Soft Cream Alert Strip (Only shown on Quad Witching / Early Close) -->
        ${(SNAPSHOT.meta?.calendar_flags || []).includes('quad_witching') ? `<div class="alert-strip" id="quadAlertStrip">
          <div class="alert-strip-head" data-action="toggle-quad">
            <div class="alert-strip-title">
              ${secIcon('tone-amber', '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" fill="currentColor" fill-opacity="0.28" stroke="none"/><path d="M12 9v4.5"/><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none"/>')}
              <span style="white-space:nowrap;">四巫日交割周期</span>
              <span class="alert-strip-meta">
                <span class="mono-num" style="font-size:11.5px;font-weight:600;color:#B45309;">${esc(SNAPSHOT.meta?.as_of_date || '')}</span>
                <span class="badge-chip pill-amber">尾盘放量去噪</span>
              </span>
            </div>
            <span style="font-size:12px;color:#B45309;font-weight:600;white-space:nowrap;flex-shrink:0;">
              ${state.quadWitchingOpen ? '收起 ▲' : '展开 ▼'}
            </span>
          </div>
          ${state.quadWitchingOpen ? `
            <div class="alert-strip-body">
              股指期货、股指期权、个股期权与个股期货同日到期结算；今日 <strong class="mono-num">SPY RVOL 1.70x</strong>、<strong class="mono-num">GRID 8.16x</strong>、<strong class="mono-num">VIG 4.08x</strong> 包含被动调仓换手，研判真突破请结合 <strong class="mono-num">CLV_Gap</strong> 与 5D 净流入交叉确认。
            </div>
          ` : ''}
        </div>` : ''}

        <!-- Top Row: Image-1 Atmospheric Mesh Score Card + Image-2 Soft Sky AI Brief -->
        <div class="overview-top-grid">
          <section class="soft-card regime-box">
            <div class="sec-header">
              <h2 class="sec-title">
                ${secIcon('tone-emerald', '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.24" stroke="none"/><path d="m8.2 12.2 2.6 2.6 5.2-5.4" stroke-width="2.6"/>')}
                Market Regime 五因子情绪仪表
              </h2>
              <span class="badge-chip" style="background:var(--lime-accent);color:var(--lime-accent-ink);border:none;font-weight:800;">风险偏好 Risk-On</span>
            </div>
            <div class="regime-inner">
              <!-- Image 1 Signature Lush Atmospheric Mesh-Gradient Hero Score Tile -->
              <div class="score-hero-tile" aria-label="市场情绪评分 +3 / 5 偏多">
                <span style="font-size:11.5px;font-weight:700;color:#FFFFFF;letter-spacing:0.04em;z-index:1;text-shadow:0 1px 4px rgba(6,78,59,0.34);">综合动能评分</span>
                <div class="score-arc-wrap">
                  <svg width="152" height="88" viewBox="0 0 144 86" style="overflow:visible;">
                    <path d="M 24 72 A 48 48 0 0 1 120 72" fill="none" stroke="rgba(255,255,255,0.34)" stroke-width="1.6" stroke-dasharray="2 5"/>
                    <path d="M 16 72 A 56 56 0 0 1 128 72" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="11" stroke-linecap="round"/>
                    <path d="M 16 72 A 56 56 0 0 1 128 72" fill="none" stroke="#FFFFFF" stroke-width="11" stroke-linecap="round"
                      stroke-dasharray="${semiLen}" stroke-dashoffset="${semiOff.toFixed(1)}"/>
                  </svg>
                  <div style="position:absolute;bottom:3px;left:0;right:0;display:inline-flex;align-items:baseline;justify-content:center;gap:2px;">
                    <span class="mono-num score-hero-val">${total > 0 ? '+' + total : total}</span>
                    <span class="mono-num" style="font-size:14px;font-weight:700;color:rgba(255,255,255,0.85);">/5</span>
                  </div>
                </div>
                <span class="score-hero-sub">${total >= 2 ? '盘面偏多' : total <= -2 ? '盘面偏空' : '中性震荡'}</span>
              </div>

              <!-- Sculptural Gradient Factor Bars with 0-axis midpoint marker -->
              <div class="regime-factors">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <span style="font-size:13.5px;font-weight:800;color:var(--text-primary);">${esc(reg.summary_tag)}</span>
                  <span class="mono-num" style="font-size:10.5px;color:var(--text-muted);">-1 偏空 · 0 中性 · +1 偏多</span>
                </div>
                ${factors.map(f => {
                  const pct = f.val > 0 ? 100 : f.val === 0 ? 50 : 18;
                  const barBg = f.val > 0
                    ? 'linear-gradient(90deg, #10B981 0%, #34D399 100%)'
                    : f.val === 0
                      ? 'linear-gradient(90deg, #3B82F6 0%, #60A5FA 100%)'
                      : 'linear-gradient(90deg, #F59E0B 0%, #FB923C 100%)';
                  const pillBg = f.val > 0 ? '#E6F9F0' : f.val === 0 ? '#EBF3FF' : '#FFF1F2';
                  const pillCol = f.val > 0 ? '#047857' : f.val === 0 ? '#1D4ED8' : '#DC2626';
                  return `
                    <div class="factor-row" title="${esc(f.hint)}">
                      <span style="color:var(--text-secondary);font-weight:600;">${f.label}</span>
                      <div class="factor-bar-track">
                        <div class="factor-bar-fill" style="width:${pct}%;background:${barBg};"></div>
                      </div>
                      <span class="mono-num factor-score-pill" style="background:${pillBg};color:${pillCol};">${f.val > 0 ? '+1' : f.val}</span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </section>

          <section class="soft-card ai-box tint-blue">
            <div class="sec-header">
              <h2 class="sec-title">
                ${secIcon('tone-blue', '<path d="M12 2.8 14.6 9.4 21.2 12l-6.6 2.6-2.6 6.6-2.6-6.6-6.6-2.6 6.6-2.6L12 2.8Z" fill="currentColor" stroke="none"/>')}
                AI 收盘早报 · 四维洞察
              </h2>
              <span class="badge-chip" style="background:var(--ink-charcoal);color:#FFFFFF;border:none;">Gemini 3.5 Flash-Lite</span>
            </div>
            <div class="ai-bullets">
              ${SNAPSHOT.ai_brief.market_bullets.map(b => `
                <div class="ai-bullet">
                  <span class="badge-chip ${b.tag === 'risk' ? 'pill-amber' : b.tag === 'anomaly' ? 'pill-violet' : b.tag === 'sector' ? 'pill-blue' : 'pill-up'}" style="flex-shrink:0;margin-top:1px;">
                    ${tagLabels[b.tag] || b.tag}
                  </span>
                  <div style="flex:1;min-width:0;">
                    <span>${esc(b.text)}</span>
                    <span style="display:inline-flex;flex-wrap:wrap;gap:4px;margin-left:4px;vertical-align:middle;">
                      ${b.tickers.map(t => `<button type="button" class="ticker-chip" data-chip-ticker="${t}">$${t}</button>`).join('')}
                    </span>
                  </div>
                </div>
              `).join('')}
            </div>
          </section>
        </div>

        <!-- 6 Core Assets Bento Grid -->
        <section>
          <div class="sec-header-plain">
            <h2 class="sec-title">
              ${secIcon('tone-blue', '<rect x="3" y="3" width="8" height="8" rx="2" fill="currentColor" stroke="none"/><rect x="13" y="3" width="8" height="8" rx="2" fill="currentColor" fill-opacity="0.55" stroke="none"/><rect x="3" y="13" width="8" height="8" rx="2" fill="currentColor" fill-opacity="0.55" stroke="none"/><rect x="13" y="13" width="8" height="8" rx="2" fill="currentColor" stroke="none"/>')}
              六大核心跨资产 Bento 锚
            </h2>
            <span style="font-size:12px;color:var(--text-muted);">真实 30 日收盘轨迹 · 点击卡片打开多周期详情</span>
          </div>
          <div class="core-grid">
            ${coreTickers.map((t, idx) => {
              const e = ETF_MAP.get(t);
              const closes = (HISTORY.series[t]?.c || []).slice(-30);
              const isHl = state.highlightedCoreTicker === t;
              const cm = CATEGORY_META[e.category];
              const cardTones = ['tone-blue', 'tone-cyan', 'tone-emerald', 'tone-violet', 'tone-amber', 'tone-rose'];
              const cardTints = ['tint-blue', 'tint-cyan', 'tint-emerald', 'tint-violet', 'tint-amber', 'tint-rose'];
              const toneCls = cardTones[idx % cardTones.length];
              const tintCls = cardTints[idx % cardTints.length];
              return `
                <article class="soft-card interactive-card core-card ${tintCls} ${isHl ? 'is-highlighted' : ''}" data-open-etf="${t}" data-core-card="${t}" tabindex="0" role="button" aria-label="查看 ${t} ${e.name_zh} 详情">
                  <div class="core-card-top">
                    <div style="display:flex;align-items:center;gap:11px;">
                      <span class="ticker-tile ${toneCls}">${t}</span>
                      <div>
                        <div style="display:flex;align-items:center;gap:6px;">
                          <span class="mono-num" style="font-size:15.5px;font-weight:800;color:var(--text-primary);">${t}</span>
                          <span style="font-size:12.5px;color:var(--text-secondary);font-weight:600;">${esc(e.name_zh)}</span>
                        </div>
                        <div style="font-size:11px;color:var(--text-muted);margin-top:1px;">
                          ${cm.short} · 量比 ${e.volume_flow.rvol.toFixed(2)}x
                        </div>
                      </div>
                    </div>
                    <span class="badge-chip mono-num ${dirPillClass(e.ret['1d'])}">${fmtPct(e.ret['1d'])}</span>
                  </div>
                  <div class="core-price-row">
                    <span class="mono-num" style="font-size:22px;font-weight:800;color:var(--text-primary);letter-spacing:-0.03em;">${fmtPrice(e.price)}</span>
                    <span class="mono-num" style="font-size:11.5px;color:var(--text-muted);">
                      5D <strong class="${dirClass(e.ret['5d'])}">${fmtPct(e.ret['5d'])}</strong> · YTD <strong class="${dirClass(e.ret.ytd)}">${fmtPct(e.ret.ytd)}</strong>
                    </span>
                  </div>
                  <div class="core-spark-wrap">
                    ${getSparklineSvg(closes, e.ret['1d'], 'core-' + t, 52)}
                  </div>
                  <div class="core-meta-row mono-num">
                    <span>RSI ${e.valuation.rsi_14.toFixed(1)} ${e.valuation.rsi_zone === 'oversold' ? '· 超卖' : ''}</span>
                    <span>200MA <strong class="${dirClass(e.valuation.ma200_dev)}">${fmtPct(e.valuation.ma200_dev)}</strong></span>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </section>

        <!-- VIX & 10Y/3M Treasury KPI Strip (Image 2 Soft-Tint Multi-Color KPI Tiles) -->
        <section class="soft-card telemetry-strip" aria-label="波动率与美债利率指标条">
          <div class="telemetry-cell tint-emerald">
            ${secIcon('tone-emerald', '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>')}
            <div style="min-width:0;">
              <div style="font-size:11.5px;color:var(--text-muted);font-weight:600;">VIX 恐慌指数</div>
              <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
                <span class="mono-num" style="font-size:19px;font-weight:800;">${vix.value.toFixed(2)}</span>
                <span class="mono-num dir-up" style="font-size:11.5px;font-weight:700;">${fmtPct(vix.chg_pct)}</span>
              </div>
            </div>
          </div>
          <div class="telemetry-cell tint-amber">
            ${secIcon('tone-amber', '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>')}
            <div style="min-width:0;">
              <div style="font-size:11.5px;color:var(--text-muted);font-weight:600;">10Y 美债 (^TNX)</div>
              <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
                <span class="mono-num" style="font-size:19px;font-weight:800;">${tnx.value.toFixed(2)}%</span>
                <span class="mono-num" style="font-size:11.5px;font-weight:700;color:#B45309;">+${tnx.chg_bp.toFixed(1)}bp</span>
              </div>
            </div>
          </div>
          <div class="telemetry-cell tint-blue">
            ${secIcon('tone-blue', '<rect x="3" y="4" width="18" height="16" rx="2" fill="currentColor" fill-opacity="0.22"/><path d="M7 12h10"/>')}
            <div style="min-width:0;">
              <div style="font-size:11.5px;color:var(--text-muted);font-weight:600;">3M 美债 (^IRX)</div>
              <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
                <span class="mono-num" style="font-size:19px;font-weight:800;">${irx.value.toFixed(2)}%</span>
                <span class="mono-num" style="font-size:11.5px;font-weight:600;color:var(--text-secondary);">+${irx.chg_bp.toFixed(1)}bp</span>
              </div>
            </div>
          </div>
          <div class="telemetry-cell tint-cyan">
            ${secIcon('tone-cyan', '<path d="M12 20V10"/><path d="M18 20V4"/><path d="M6 20v-4"/>')}
            <div style="min-width:0;">
              <div style="font-size:11.5px;color:var(--text-muted);font-weight:600;">10Y-3M 利差</div>
              <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
                <span class="mono-num" style="font-size:19px;font-weight:800;color:#0284C7;">+${reg.spread_10y_3m_pct.toFixed(2)}%</span>
                <span style="font-size:11px;color:var(--text-muted);">正斜率</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Compact 11-Sector Rotation Capsule Bar -->
        <section class="soft-card sector-capsule-bar">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${secIcon('tone-emerald', '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.14"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>')}
            <span style="font-size:14px;font-weight:700;">11 大行业轮动分布</span>
            <div class="sector-capsule-pills">
              <span class="badge-chip pill-up">领涨 · ${qCounts.leading}${qCounts.leading ? ' (' + sectors.filter(s => s.rrg?.quadrant === 'leading').map(s => s.ticker).slice(0, 4).join('/') + ')' : ''}</span>
              <span class="badge-chip pill-blue">改善 · ${qCounts.improving}${qCounts.improving ? ' (' + sectors.filter(s => s.rrg?.quadrant === 'improving').map(s => s.ticker).slice(0, 3).join('/') + ')' : ''}</span>
              <span class="badge-chip pill-amber">转弱 · ${qCounts.weakening}${qCounts.weakening ? ' (' + sectors.filter(s => s.rrg?.quadrant === 'weakening').map(s => s.ticker).slice(0, 4).join('/') + ')' : ''}</span>
              <span class="badge-chip pill-down">落后 · ${qCounts.lagging}${qCounts.lagging ? ' (' + sectors.filter(s => s.rrg?.quadrant === 'lagging').map(s => s.ticker).slice(0, 3).join('/') + ')' : ''}</span>
            </div>
          </div>
          <button type="button" class="btn-ghost" data-jump-tab="rotation" style="color:var(--brand);border-color:var(--brand-border);background:var(--brand-soft);">
            打开极坐标轮动雷达 →
          </button>
        </section>

        <!-- Dual Column: Top 6 Volume Anomalies & Top 5 News -->
        <div class="dual-col-grid">
          <section class="soft-card" style="padding:18px;">
            <div class="sec-header">
              <h2 class="sec-title">
                ${secIcon('tone-violet', '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" fill-opacity="0.18"/>')}
                放量异动雷达 Top 6
              </h2>
              <button type="button" class="btn-ghost" data-jump-tab="rotation" style="height:28px;font-size:11.5px;">完整雷达 →</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${topAnom.map(e => {
                const act = VOL_ACTION_META[e.volume_flow.volume_action] || VOL_ACTION_META.neutral;
                return `
                  <div class="list-row" data-open-etf="${e.ticker}" tabindex="0" role="button">
                    <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                      <span class="mono-num" style="font-weight:800;font-size:13.5px;width:48px;color:var(--text-primary);">${e.ticker}</span>
                      <span style="font-size:12.5px;color:var(--text-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(e.name_zh)}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                      <span class="badge-chip ${act.cls}">${act.label}</span>
                      <span class="mono-num" style="font-size:12px;color:#0891B2;font-weight:700;">${e.volume_flow.rvol.toFixed(2)}x</span>
                      <span class="mono-num ${dirClass(e.ret['1d'])}" style="font-weight:700;width:60px;text-align:right;">${fmtPct(e.ret['1d'])}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </section>

          <section class="soft-card" style="padding:18px;">
            <div class="sec-header">
              <h2 class="sec-title">
                ${secIcon('tone-cyan', '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" fill="currentColor" fill-opacity="0.14"/><path d="M10 6h8M10 10h8M10 14h5"/>')}
                华尔街中文快讯 Top 5
              </h2>
              <button type="button" class="btn-ghost" data-jump-tab="macro" style="height:28px;font-size:11.5px;">全部 20 条 →</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${sortedNews.map(n => `
                <div class="list-row" style="flex-direction:column;align-items:stretch;gap:5px;cursor:default;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <span style="font-size:11px;color:var(--text-muted);">${esc(n.source)} · ${esc((n.published_at || '').slice(5, 16).replace('T', ' '))}</span>
                    <div style="display:flex;gap:4px;">
                      ${n.tickers.map(tk => `<button type="button" class="ticker-chip" data-open-etf="${tk}">$${tk}</button>`).join('')}
                    </div>
                  </div>
                  <div style="font-size:12.8px;color:var(--text-primary);font-weight:600;">${esc(n.title_zh || n.title)}</div>
                </div>
              `).join('')}
            </div>
          </section>
        </div>
      `;
    }

    // =========================================================================
    // VIEW 2: ROTATION RADAR (Glare-Free Polar Compass + Clean Stacked Lanes)
    // =========================================================================
    function buildPolarCompassSvg(groupEtfs, focusTicker, quadFilter) {
      const isMob = typeof window !== 'undefined' && window.innerWidth <= 768;
      const W = 560, H = 480;
      const cx = 280, cy = 240;
      const R_DEAD = 26, R_MAX = isMob ? 156 : 152;
      const rings = [58, 105, R_MAX];

      let maxDist = 2.5;
      groupEtfs.forEach(e => {
        (e.rrg.tail || []).forEach(pt => {
          const dt = Math.hypot(pt.rs - 100, pt.mom - 100);
          if (dt > maxDist) maxDist = dt;
        });
      });

      function mapPoint(rs, mom) {
        const dx = rs - 100, dy = mom - 100;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-6) return { x: cx, y: cy };
        const rPx = R_DEAD + Math.pow(Math.min(1, dist / maxDist), 0.72) * (R_MAX - R_DEAD);
        return { x: cx + (dx / dist) * rPx, y: cy - (dy / dist) * rPx };
      }

      const nodes = groupEtfs.map(e => {
        const last = e.rrg.tail[e.rrg.tail.length - 1];
        const pt = mapPoint(last.rs, last.mom);
        const q = e.rrg.quadrant;
        return { etf: e, x: pt.x, y: pt.y, rs: last.rs, mom: last.mom, quad: q, color: PAL.quad[q] || PAL.muted };
      });

      const leftNodes = nodes.filter(n => n.x < cx).sort((a, b) => a.y - b.y);
      const rightNodes = nodes.filter(n => n.x >= cx).sort((a, b) => a.y - b.y);

      function layoutSideLabels(sideNodes, isRight) {
        if (sideNodes.length === 0) return [];
        const minY = 48, maxY = 430;
        const maxPossibleGap = sideNodes.length > 1 ? Math.floor((maxY - minY) / (sideNodes.length - 1)) : 30;
        const minGap = Math.max(25, Math.min(31, maxPossibleGap));
        // Distribute initial target Y with gentle spread so dense lower-right clusters separate cleanly
        const items = sideNodes.map((n, idx) => {
          const ang = Math.atan2(n.y - cy, n.x - cx);
          const rawY = cy + Math.sin(ang) * 172;
          const evenY = sideNodes.length > 1 ? minY + (idx / (sideNodes.length - 1)) * (maxY - minY) : cy;
          const blended = sideNodes.length >= 6 ? rawY * 0.52 + evenY * 0.48 : rawY;
          return { node: n, ly: Math.max(minY, Math.min(maxY, blended)) };
        });
        for (let i = 1; i < items.length; i++) {
          if (items[i].ly - items[i - 1].ly < minGap) items[i].ly = items[i - 1].ly + minGap;
        }
        if (items[items.length - 1].ly > maxY) {
          items[items.length - 1].ly = maxY;
          for (let i = items.length - 2; i >= 0; i--) {
            if (items[i + 1].ly - items[i].ly < minGap) items[i].ly = items[i + 1].ly - minGap;
          }
        }
        return items.map(it => {
          const dyNorm = Math.min(0.95, Math.abs(it.ly - cy) / 212);
          const xOffset = (isMob ? 168 : 154) + (1 - dyNorm * dyNorm) * (isMob ? 16 : 18);
          return { ...it, lx: isRight ? cx + xOffset : cx - xOffset, isRight };
        });
      }

      const placedLabels = [...layoutSideLabels(leftNodes, false), ...layoutSideLabels(rightNodes, true)];
      const labelByTicker = new Map(placedLabels.map(p => [p.node.etf.ticker, p]));

      let trailSvg = '';
      if (focusTicker) {
        const fn = nodes.find(n => n.etf.ticker === focusTicker);
        if (fn) {
          const tailPts = fn.etf.rrg.tail.map(pt => ({ ...mapPoint(pt.rs, pt.mom), raw: pt }));
          const pathSegments = [];
          for (let i = 0; i < tailPts.length - 1; i++) {
            const p1 = tailPts[i], p2 = tailPts[i + 1];
            const op = 0.30 + (i / (tailPts.length - 1)) * 0.70;
            pathSegments.push(`
              <line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}"
                stroke="${fn.color}" stroke-width="${(1.8 + (i / 7) * 1.6).toFixed(1)}"
                stroke-opacity="${op.toFixed(2)}" stroke-linecap="round"
                marker-end="url(#arrow-${fn.quad})" />
            `);
          }
          const startPt = tailPts[0], nextPt = tailPts[1] || startPt, endPt = tailPts[tailPts.length - 1];
          // Push start badge cleanly AWAY from the outgoing trail segment (zero text collision!)
          const vx = startPt.x - nextPt.x, vy = startPt.y - nextPt.y;
          const vLen = Math.hypot(vx, vy) || 1;
          const lblX = Math.max(58, Math.min(W - 58, startPt.x + (vx / vLen) * 22));
          const lblY = Math.max(54, Math.min(H - 54, startPt.y + (vy / vLen) * 18 + (vy >= 0 ? 12 : -10)));
          const startTag = `起点 ${fn.etf.rrg.tail[0].d.slice(5)}`;
          const pillW = 66, pillH = 17;
          trailSvg = `
            <g class="compass-trail-layer">
              ${pathSegments.join('')}
              ${tailPts.slice(0, -1).map((p, idx) => `
                <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${idx === 0 ? 4.4 : 2.6}"
                  fill="${idx === 0 ? '#FFFFFF' : fn.color}" stroke="${fn.color}" stroke-width="1.8" />
              `).join('')}
              <g pointer-events="none">
                <rect x="${(lblX - pillW / 2).toFixed(1)}" y="${(lblY - pillH / 2).toFixed(1)}" width="${pillW}" height="${pillH}" rx="6"
                  fill="rgba(255,255,255,0.95)" stroke="${fn.color}" stroke-opacity="0.45" stroke-width="1"/>
                <text x="${lblX.toFixed(1)}" y="${(lblY + 3.4).toFixed(1)}"
                  text-anchor="middle" font-size="9.5" font-weight="700" fill="#334155" class="mono-num">
                  ${startTag}
                </text>
              </g>
              <circle cx="${endPt.x.toFixed(1)}" cy="${endPt.y.toFixed(1)}" r="12" fill="none" stroke="${fn.color}" stroke-width="1.8" stroke-opacity="0.45"/>
            </g>
          `;
        }
      }

      return `
        <svg class="compass-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="极坐标动能罗盘">
          <defs>
            ${Object.keys(QUAD_META).map(qk => `
              <marker id="arrow-${qk}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                <path d="M 1 2 L 8 5 L 1 8 z" fill="${PAL.quad[qk]}" />
              </marker>
            `).join('')}
          </defs>

          <!-- Soft Pastel Quadrant Tints (Zero Glare) -->
          <rect x="${cx}" y="42" width="${W/2 - 14}" height="${cy - 42}" fill="#ECFDF5" fill-opacity="0.68" rx="10"/>
          <rect x="14" y="42" width="${cx - 14}" height="${cy - 42}" fill="#EFF6FF" fill-opacity="0.72" rx="10"/>
          <rect x="14" y="${cy}" width="${cx - 14}" height="${H - cy - 42}" fill="#FEF2F2" fill-opacity="0.62" rx="10"/>
          <rect x="${cx}" y="${cy}" width="${W/2 - 14}" height="${H - cy - 42}" fill="#FFFBEB" fill-opacity="0.72" rx="10"/>

          <!-- Crisp Matte Concentric Rings -->
          ${rings.map((rr, idx) => `
            <circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" stroke="${idx === 2 ? '#CBD5E1' : '#E2E8F0'}" stroke-width="${idx === 2 ? 1.3 : 1}" stroke-dasharray="${idx < 2 ? '3 4' : ''}" />
          `).join('')}

          <line x1="20" y1="${cy}" x2="${W - 20}" y2="${cy}" stroke="#CBD5E1" stroke-width="1.2"/>
          <line x1="${cx}" y1="42" x2="${cx}" y2="${H - 42}" stroke="#CBD5E1" stroke-width="1.2"/>

          <text x="26" y="30" font-size="11.5" font-weight="700" fill="${PAL.quad.improving}">↖ 改善 Improving</text>
          <text x="${W - 26}" y="30" text-anchor="end" font-size="11.5" font-weight="700" fill="${PAL.quad.leading}">领涨 Leading ↗</text>
          <text x="26" y="${H - 26}" font-size="11.5" font-weight="700" fill="${PAL.quad.lagging}">↙ 落后 Lagging</text>
          <text x="${W - 26}" y="${H - 26}" text-anchor="end" font-size="11.5" font-weight="700" fill="${PAL.quad.weakening}">转弱 Weakening ↘</text>
          <text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#64748B">顺时针轮动生命周期：改善 → 领涨 → 转弱 → 落后</text>

          ${nodes.map(n => {
            const lbl = labelByTicker.get(n.etf.ticker);
            if (!lbl) return '';
            const isFocus = focusTicker === n.etf.ticker;
            const dimmed = (quadFilter !== 'all' && n.quad !== quadFilter) || (focusTicker && !isFocus);
            const anchorX = lbl.isRight ? lbl.lx - 4 : lbl.lx + 4;
            return `
              <line x1="${n.x.toFixed(1)}" y1="${n.y.toFixed(1)}" x2="${anchorX.toFixed(1)}" y2="${lbl.ly.toFixed(1)}"
                stroke="${isFocus ? n.color : '#94A3B8'}"
                stroke-width="${isFocus ? 1.7 : 0.9}"
                stroke-dasharray="${isFocus ? '' : '2 2'}"
                stroke-opacity="${dimmed ? 0.22 : isFocus ? 0.95 : 0.65}" />
            `;
          }).join('')}

          ${trailSvg}

          <!-- Center SPY Benchmark Anchor -->
          <circle cx="${cx}" cy="${cy}" r="19" fill="#FFFFFF" stroke="#2563EB" stroke-width="1.8"/>
          <text x="${cx}" y="${cy - 1}" text-anchor="middle" font-size="10" font-weight="800" fill="#1E293B" class="mono-num">SPY</text>
          <text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="8.5" fill="#64748B" class="mono-num">100</text>

          ${nodes.map(n => {
            const isFocus = focusTicker === n.etf.ticker;
            const dimmed = (quadFilter !== 'all' && n.quad !== quadFilter) || (focusTicker && !isFocus);
            const isTransition = n.etf.rrg.quadrant !== n.etf.rrg.prev_quadrant;
            return `
              <g class="compass-node" data-compass-ticker="${n.etf.ticker}" tabindex="0" role="button" aria-label="聚焦 ${n.etf.ticker} ${esc(n.etf.name_zh)}" style="cursor:pointer;opacity:${dimmed ? 0.25 : 1};transition:opacity 160ms;">
                ${isTransition ? `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="10.5" fill="none" stroke="${n.color}" stroke-width="1.3" stroke-dasharray="2 2"/>` : ''}
                <circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${isFocus ? 8 : 6}" fill="${n.color}" stroke="#FFFFFF" stroke-width="2" />
              </g>
            `;
          }).join('')}

          ${placedLabels.map(lbl => {
            const n = lbl.node;
            const isFocus = focusTicker === n.etf.ticker;
            const dimmed = (quadFilter !== 'all' && n.quad !== quadFilter) || (focusTicker && !isFocus);
            const w = isMob ? 68 : 96, h = isMob ? 24 : 21;
            const bx = lbl.isRight ? Math.min(W - w - 6, lbl.lx) : Math.max(6, lbl.lx - w);
            const by = lbl.ly - h / 2;
            const labelTxt = isMob ? n.etf.ticker : `${n.etf.ticker} ${esc(n.etf.name_zh.slice(0, 4))}`;
            return `
              <g class="compass-label" data-compass-ticker="${n.etf.ticker}" tabindex="0" role="button" aria-label="聚焦 ${n.etf.ticker} ${esc(n.etf.name_zh)}" style="cursor:pointer;opacity:${dimmed ? 0.32 : 1};transition:opacity 160ms;">
                <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w}" height="${h}" rx="7"
                  fill="#FFFFFF" stroke="${isFocus ? n.color : '#CBD5E1'}" stroke-width="${isFocus ? 1.8 : 1}"/>
                <circle cx="${(bx + 10).toFixed(1)}" cy="${lbl.ly.toFixed(1)}" r="${isMob ? 3.8 : 3.2}" fill="${n.color}"/>
                <text x="${(bx + 17.5).toFixed(1)}" y="${(lbl.ly + (isMob ? 4.4 : 3.6)).toFixed(1)}" font-size="${isMob ? 12.2 : 9.8}" font-weight="${isFocus ? 800 : 700}" fill="#1E293B" class="${isMob ? 'mono-num' : ''}">
                  ${labelTxt}
                </text>
              </g>
            `;
          }).join('')}
        </svg>
      `;
    }

    function pickRepresentativeFocusOptions(groupEtfs) {
      if (!groupEtfs || groupEtfs.length === 0) return [];
      const picked = [], used = new Set();
      const addPick = (e, tag) => { if (!e || used.has(e.ticker)) return; used.add(e.ticker); picked.push({ etf: e, tag }); };
      const trans = groupEtfs.find(e => e.rrg.quadrant !== e.rrg.prev_quadrant) || groupEtfs.find(e => e.rrg.quadrant === 'improving');
      if (trans) {
        const trLbl = trans.rrg.quadrant !== trans.rrg.prev_quadrant ? `${QUAD_META[trans.rrg.prev_quadrant].label}→${QUAD_META[trans.rrg.quadrant].label}` : '改善动能';
        addPick(trans, trLbl);
      }
      const topLead = groupEtfs.filter(e => e.rrg.quadrant === 'leading').sort((a, b) => (b.ret['1d'] ?? 0) - (a.ret['1d'] ?? 0))[0]
        || groupEtfs.slice().sort((a, b) => (b.ret['1d'] ?? 0) - (a.ret['1d'] ?? 0))[0];
      addPick(topLead, '领涨先锋');
      const lagOrVol = groupEtfs.filter(e => !used.has(e.ticker) && e.rrg.quadrant === 'lagging').sort((a, b) => b.volume_flow.rvol - a.volume_flow.rvol)[0]
        || groupEtfs.filter(e => !used.has(e.ticker)).sort((a, b) => b.volume_flow.rvol - a.volume_flow.rvol)[0];
      if (lagOrVol) {
        addPick(lagOrVol, lagOrVol.rrg.quadrant === 'lagging' ? `落后量比 ${lagOrVol.volume_flow.rvol.toFixed(1)}x` : `放量 ${lagOrVol.volume_flow.rvol.toFixed(1)}x`);
      }
      return picked.slice(0, 3);
    }

    function renderFocusAnalysisCard(focusEtf, groupEtfs) {
      if (!focusEtf) {
        const quickOpts = pickRepresentativeFocusOptions(groupEtfs);
        return `
          <div class="focus-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
              <span style="font-size:12.5px;font-weight:700;color:#1D4ED8;">焦点轨迹 · <span style="font-weight:500;color:var(--text-secondary);"><span class="hide-on-mobile">悬停或点击左侧罗盘 / 下方列表展开 8 周轨迹</span><span class="show-on-mobile">轻点上方罗盘或下方列表展开 8 周轨迹</span></span></span>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${quickOpts.map(o => `<button type="button" class="ticker-chip" data-focus-ticker="${o.etf.ticker}">聚焦 ${o.etf.ticker} (${esc(o.tag)})</button>`).join('')}
            </div>
          </div>
        `;
      }
      const tail = focusEtf.rrg.tail;
      const start = tail[0], end = tail[tail.length - 1];
      const q = focusEtf.rrg.quadrant, pq = focusEtf.rrg.prev_quadrant;
      const qm = QUAD_META[q], pqm = QUAD_META[pq];
      const transitioned = q !== pq;
      let semanticNote = '';
      if (focusEtf.ticker === 'XLK') semanticNote = '科技板块从 Lagging 正式跨象限跃迁至 Improving（5D 大涨 +7.82%），RS 动能强力拐头向上。';
      else if (focusEtf.ticker === 'XLE') semanticNote = '周度相对强弱仍在落后区（RS 98.90），但今日放量 1.81x 反弹 +2.32%，提示日内资金抄底与周度趋势背离。';
      else if (transitioned) semanticNote = `上周至本周发生跨象限跃迁：由「${pqm.label}」切入「${qm.label}」，建议关注动量方向延续性。`;
      else semanticNote = `连续维持在「${qm.label}」象限（${qm.desc}），今日成交量相对均值 ${focusEtf.volume_flow.rvol.toFixed(2)}x。`;

      return `
        <div class="focus-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="mono-num" style="font-size:16px;font-weight:800;">${focusEtf.ticker}</span>
              <span style="font-size:13.5px;font-weight:700;">${esc(focusEtf.name_zh)}</span>
              <span class="badge-chip" style="color:${qm.cssVar};background:${qm.softBg};border:1px solid ${qm.border};">
                ${transitioned ? `${pqm.label} → ${qm.label}` : qm.label}
              </span>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn-ghost" style="height:26px;font-size:11px;padding:0 9px;" data-open-etf="${focusEtf.ticker}">多周期详情</button>
              <button type="button" class="btn-ghost" style="height:26px;font-size:11px;padding:0 9px;" data-focus-ticker="">清除聚焦</button>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;font-size:11px;margin-bottom:8px;">
            <div style="padding:7px 8px;border-radius:9px;background:rgba(255,255,255,0.85);border:1px solid var(--divider);min-width:0;">
              <div style="color:var(--text-muted);font-size:10px;">8周 RS-Ratio</div>
              <div class="mono-num" style="font-weight:700;white-space:nowrap;">${start.rs.toFixed(1)}→${end.rs.toFixed(1)}</div>
            </div>
            <div style="padding:7px 8px;border-radius:9px;background:rgba(255,255,255,0.85);border:1px solid var(--divider);min-width:0;">
              <div style="color:var(--text-muted);font-size:10px;">8周 RS-Mom</div>
              <div class="mono-num" style="font-weight:700;white-space:nowrap;">${start.mom.toFixed(1)}→${end.mom.toFixed(1)}</div>
            </div>
            <div style="padding:7px 8px;border-radius:9px;background:rgba(255,255,255,0.85);border:1px solid var(--divider);min-width:0;">
              <div style="color:var(--text-muted);font-size:10px;">日内 / RVOL</div>
              <div class="mono-num" style="white-space:nowrap;"><strong class="${dirClass(focusEtf.ret['1d'])}">${fmtPct(focusEtf.ret['1d'])}</strong> ${focusEtf.volume_flow.rvol.toFixed(2)}x</div>
            </div>
          </div>
          <div style="font-size:12px;color:var(--text-secondary);line-height:1.5;">${esc(semanticNote)}</div>
        </div>
      `;
    }

    function renderRotation() {
      const groupEtfs = SNAPSHOT.etfs.filter(e => e.rrg_group === state.rotGroup && e.rrg?.rrg_eligible && e.rrg.tail?.length > 0);
      const qCounts = { leading: 0, improving: 0, weakening: 0, lagging: 0 };
      groupEtfs.forEach(e => { if (qCounts[e.rrg.quadrant] !== undefined) qCounts[e.rrg.quadrant]++; });
      const visibleMatrix = groupEtfs
        .filter(e => state.rotQuadFilter === 'all' || e.rrg.quadrant === state.rotQuadFilter)
        .slice().sort((a, b) => (b.ret['1d'] ?? 0) - (a.ret['1d'] ?? 0));
      const focusEtf = state.rotFocusTicker ? groupEtfs.find(e => e.ticker === state.rotFocusTicker) || null : null;

      const catTiles = Object.entries(CATEGORY_META).map(([cid, cm]) => {
        const items = SNAPSHOT.etfs.filter(e => e.category === cid);
        const avg = items.reduce((acc, e) => acc + (e.ret[state.heatHorizon] ?? 0), 0) / Math.max(1, items.length);
        const leader = items.slice().sort((a, b) => (b.ret[state.heatHorizon] ?? -999) - (a.ret[state.heatHorizon] ?? -999))[0];
        return { cid, cm, count: items.length, avg, leader };
      });

      const nonCash = SNAPSHOT.etfs.filter(e => !e.flags.includes('ultra_low_vol_cash'));
      const levelCounts = {
        heavy_turnover: nonCash.filter(e => e.volume_flow.anomaly_level === 'heavy_turnover').length,
        breakout_buy: nonCash.filter(e => e.volume_flow.volume_action === 'breakout_buy' && e.volume_flow.rvol >= 1.5).length,
        heavy_sell: nonCash.filter(e => e.volume_flow.volume_action === 'heavy_sell').length
      };
      let radarList = nonCash.slice().sort((a, b) => b.volume_flow.rvol - a.volume_flow.rvol);
      if (state.anomalyFilter === 'heavy_turnover') radarList = radarList.filter(e => e.volume_flow.anomaly_level === 'heavy_turnover');
      else if (state.anomalyFilter === 'breakout_buy') radarList = radarList.filter(e => e.volume_flow.volume_action === 'breakout_buy' && e.volume_flow.rvol >= 1.5);
      else if (state.anomalyFilter === 'heavy_sell') radarList = radarList.filter(e => e.volume_flow.volume_action === 'heavy_sell');
      radarList = radarList.slice(0, 10);
      const qOrder = ['leading', 'improving', 'weakening', 'lagging'];

      return `
        <section class="soft-card rotation-toolbar">
          <div class="group-pills" role="group" aria-label="轮动分组">
            ${RRG_GROUPS.map(g => `<button type="button" class="filter-pill ${state.rotGroup === g.id ? 'active' : ''}" data-rot-group="${g.id}">${g.name}</button>`).join('')}
          </div>
          <div class="seg-control" role="group" aria-label="轮动视图切换">
            <button type="button" class="seg-btn ${state.rotScheme === 'A' ? 'active' : ''}" data-rot-scheme="A" id="schemeABtn">极坐标动能罗盘</button>
            <button type="button" class="seg-btn ${state.rotScheme === 'B' ? 'active' : ''}" data-rot-scheme="B" id="schemeBBtn">四象限卡片栈</button>
          </div>
        </section>

        ${state.rotScheme === 'A' ? `
          <div class="compass-layout">
            <section class="soft-card compass-stage">
              <div class="sec-header" style="width:100%;">
                <h2 class="sec-title">
                  ${secIcon('tone-emerald', '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.14"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>')}
                  极坐标动能罗盘 (${RRG_GROUPS.find(g => g.id === state.rotGroup).name})
                </h2>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                  <button type="button" class="filter-pill ${state.rotQuadFilter === 'all' ? 'active' : ''}" data-rot-quad="all" style="padding:3px 9px;font-size:11px;">全部 ${groupEtfs.length}</button>
                  ${qOrder.map(q => `<button type="button" class="filter-pill ${state.rotQuadFilter === q ? 'active' : ''}" data-rot-quad="${q}" style="padding:3px 9px;font-size:11px;">${QUAD_META[q].label} ${qCounts[q]}</button>`).join('')}
                </div>
              </div>
              <div id="compassSvgHost" style="width:100%;display:flex;justify-content:center;">
                ${buildPolarCompassSvg(groupEtfs, focusEtf?.ticker || null, state.rotQuadFilter)}
              </div>
            </section>

            <section class="soft-card pulse-matrix-panel">
              <div id="focusCardHost">${renderFocusAnalysisCard(focusEtf, groupEtfs)}</div>
              <div class="sec-header-plain" style="margin:4px 0 0;">
                <h3 class="sec-title" style="font-size:13.5px;">象限脉冲矩阵 <span class="hide-on-mobile" style="font-weight:500;font-size:11.5px;color:var(--text-muted);">(悬停/点击联动罗盘)</span></h3>
                <span class="mono-num" style="font-size:11px;color:var(--text-muted);">共 ${visibleMatrix.length} 项${visibleMatrix.length > 6 ? ' · 可滚动' : ''}</span>
              </div>
              <div class="pulse-list-wrap">
                <div class="pulse-list">
                  ${visibleMatrix.map(e => {
                    const q = e.rrg.quadrant, pq = e.rrg.prev_quadrant, qm = QUAD_META[q];
                    const last = e.rrg.tail[e.rrg.tail.length - 1], prev = e.rrg.tail[e.rrg.tail.length - 2] || last;
                    const momArrow = last.mom >= prev.mom ? '↗' : '↘';
                    const isFocus = focusEtf?.ticker === e.ticker;
                    return `
                      <div class="pulse-row ${isFocus ? 'active' : ''}" data-pulse-ticker="${e.ticker}" tabindex="0" role="button">
                        <div style="min-width:0;">
                          <div class="mono-num" style="font-weight:800;font-size:13px;">${e.ticker}</div>
                          <div style="font-size:10.5px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(e.name_zh.slice(0, 5))}</div>
                        </div>
                        <div style="display:flex;align-items:center;">
                          <span class="badge-chip" style="color:${qm.cssVar};background:${qm.softBg};border:1px solid ${qm.border};font-size:10.5px;padding:2px 7px;">
                            ${q !== pq ? `${QUAD_META[pq].label}→${qm.label}` : qm.label} ${momArrow}
                          </span>
                        </div>
                        <span class="mono-num" style="font-size:11.5px;color:var(--text-muted);text-align:right;">RS ${last.rs.toFixed(1)}</span>
                        <span class="mono-num ${dirClass(e.ret['1d'])}" style="font-weight:700;font-size:12.5px;text-align:right;">${fmtPct(e.ret['1d'])}</span>
                        <span class="mono-num pulse-rvol" style="font-size:11px;color:#0891B2;font-weight:600;text-align:right;">${e.volume_flow.rvol.toFixed(2)}x</span>
                      </div>
                    `;
                  }).join('')}
                </div>
                ${visibleMatrix.length > 6 ? `<div class="pulse-list-fade" aria-hidden="true"></div>` : ''}
              </div>
            </section>
          </div>
        ` : `
          <section class="soft-card" style="padding:18px;">
            <div class="sec-header">
              <h2 class="sec-title">
                ${secIcon('tone-emerald', '<rect x="3" y="4" width="18" height="4" rx="1.5" fill="currentColor" fill-opacity="0.18"/><rect x="3" y="10" width="18" height="4" rx="1.5"/><rect x="3" y="16" width="18" height="4" rx="1.5" fill="currentColor" fill-opacity="0.18"/>')}
                四象限模块卡片栈 · 零坐标门槛直读版
              </h2>
              <span style="font-size:12px;color:var(--text-muted);">点击任意卡片打开多周期详情</span>
            </div>
            <div class="stack-lanes-grid">
              ${qOrder.map(q => {
                const qm = QUAD_META[q];
                const list = groupEtfs.filter(e => e.rrg.quadrant === q).sort((a, b) => (b.ret['1d'] ?? 0) - (a.ret['1d'] ?? 0));
                const laneGrad = q === 'leading'
                  ? 'linear-gradient(180deg, rgba(16,185,129,0.09) 0%, #F8FAFD 76px)'
                  : q === 'improving'
                    ? 'linear-gradient(180deg, rgba(59,130,246,0.09) 0%, #F8FAFD 76px)'
                    : q === 'weakening'
                      ? 'linear-gradient(180deg, rgba(245,158,11,0.10) 0%, #F8FAFD 76px)'
                      : 'linear-gradient(180deg, rgba(239,68,68,0.09) 0%, #F8FAFD 76px)';
                return `
                  <div class="stack-lane" style="background:${laneGrad};">
                    <div style="display:flex;align-items:center;justify-content:space-between;">
                      <span style="font-weight:700;font-size:13.5px;color:${qm.cssVar};">${qm.label} · ${qm.en}</span>
                      <span class="badge-chip mono-num" style="color:${qm.cssVar};background:${qm.softBg};border:1px solid ${qm.border};">${list.length}</span>
                    </div>
                    <div style="font-size:11px;color:var(--text-muted);">${qm.desc}</div>
                    <div style="display:flex;flex-direction:column;gap:8px;margin-top:2px;">
                      ${list.length === 0 ? `<div style="font-size:12px;color:var(--text-muted);padding:16px 0;text-align:center;">该组今日无标的</div>` : list.map(e => {
                        const last = e.rrg.tail[e.rrg.tail.length - 1], prev = e.rrg.tail[e.rrg.tail.length - 2] || last;
                        const arrow = last.mom >= prev.mom ? '↗ 动能加速' : '↘ 动能趋缓';
                        const rsWidth = Math.max(12, Math.min(100, (last.rs - 94) * 8.5));
                        return `
                          <div class="stack-card" data-open-etf="${e.ticker}" tabindex="0" role="button">
                            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                              <span class="mono-num" style="font-weight:800;font-size:13.5px;">${e.ticker} <span style="font-weight:500;font-size:12px;color:var(--text-secondary);">${esc(e.name_zh)}</span></span>
                              <span class="mono-num ${dirClass(e.ret['1d'])}" style="font-weight:700;font-size:12.5px;">${fmtPct(e.ret['1d'])}</span>
                            </div>
                            <div title="相对强度分位 (RS-Ratio)" style="height:6px;border-radius:99px;background:#EDF2F7;overflow:hidden;margin-bottom:6px;">
                              <div style="height:100%;width:${rsWidth.toFixed(0)}%;background:${qm.cssVar};border-radius:99px;opacity:0.75;"></div>
                            </div>
                            <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;color:var(--text-muted);" class="mono-num">
                              <span>${arrow}</span>
                              <span>RS ${last.rs.toFixed(1)} · ${e.volume_flow.rvol.toFixed(2)}x</span>
                            </div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </section>
        `}

        <div class="dual-col-grid">
          <section class="soft-card" style="padding:18px;">
            <div class="sec-header">
              <h2 class="sec-title">
                ${secIcon('tone-blue', '<rect x="3" y="3" width="18" height="18" rx="3" fill="currentColor" fill-opacity="0.14"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>')}
                8 大资产分类热力图
              </h2>
              <div class="seg-control">
                ${['1d', '5d', '1m', 'ytd'].map(h => `<button type="button" class="seg-btn ${state.heatHorizon === h ? 'active' : ''}" data-heat-horizon="${h}">${h.toUpperCase()}</button>`).join('')}
              </div>
            </div>
            <div class="heat-grid">
              ${catTiles.map(ct => {
                const pos = state.convention === 'cn' ? ct.avg < 0 : ct.avg >= 0;
                const bg = pos ? '#ECFDF5' : '#FEF2F2';
                const bd = pos ? '#BBF7D0' : '#FECACA';
                return `
                  <div class="heat-tile" style="background:${bg};border-color:${bd};" data-open-etf="${ct.leader.ticker}" tabindex="0" role="button">
                    <div style="font-size:11px;color:var(--text-muted);font-weight:600;">${ct.cm.layer} · ${ct.count}只</div>
                    <div style="font-size:13px;font-weight:700;margin:3px 0;color:var(--text-primary);">${ct.cm.short}</div>
                    <div class="mono-num ${dirClass(ct.avg)}" style="font-size:15.5px;font-weight:800;">${fmtPct(ct.avg)}</div>
                    <div style="font-size:11px;color:var(--text-secondary);margin-top:3px;">领涨: <strong class="mono-num">${ct.leader.ticker}</strong></div>
                  </div>
                `;
              }).join('')}
            </div>
          </section>

          <section class="soft-card" style="padding:18px;">
            <div class="sec-header">
              <h2 class="sec-title">
                ${secIcon('tone-violet', '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" fill-opacity="0.18"/>')}
                动态量价异动雷达
              </h2>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                <button type="button" class="filter-pill ${state.anomalyFilter === 'all' ? 'active' : ''}" data-anom-filter="all" style="padding:3px 9px;font-size:11px;">全部活跃</button>
                ${levelCounts.heavy_turnover > 0 ? `<button type="button" class="filter-pill ${state.anomalyFilter === 'heavy_turnover' ? 'active' : ''}" data-anom-filter="heavy_turnover" style="padding:3px 9px;font-size:11px;">巨量换手 (${levelCounts.heavy_turnover})</button>` : ''}
                ${levelCounts.breakout_buy > 0 ? `<button type="button" class="filter-pill ${state.anomalyFilter === 'breakout_buy' ? 'active' : ''}" data-anom-filter="breakout_buy" style="padding:3px 9px;font-size:11px;">放量强攻 (${levelCounts.breakout_buy})</button>` : ''}
                ${levelCounts.heavy_sell > 0 ? `<button type="button" class="filter-pill ${state.anomalyFilter === 'heavy_sell' ? 'active' : ''}" data-anom-filter="heavy_sell" style="padding:3px 9px;font-size:11px;">放量下杀 (${levelCounts.heavy_sell})</button>` : ''}
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:7px;">
              ${radarList.map(e => {
                const act = VOL_ACTION_META[e.volume_flow.volume_action] || VOL_ACTION_META.neutral;
                return `
                  <div class="list-row" data-open-etf="${e.ticker}" tabindex="0" role="button">
                    <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                      <span class="mono-num" style="font-weight:800;width:48px;">${e.ticker}</span>
                      <span style="font-size:12.5px;color:var(--text-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(e.name_zh)}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:7px;flex-shrink:0;">
                      <span class="badge-chip ${act.cls}">${act.label}</span>
                      <span class="mono-num" style="font-size:12px;color:#0891B2;font-weight:700;">${e.volume_flow.rvol.toFixed(2)}x</span>
                      <span class="mono-num ${dirClass(e.ret['1d'])}" style="font-weight:700;width:58px;text-align:right;">${fmtPct(e.ret['1d'])}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </section>
        </div>
      `;
    }

    // =========================================================================
    // VIEW 3: HOLDINGS & WATCHLIST
    // =========================================================================
    function renderHoldings() {
      const items = state.watchlist.map(t => ETF_MAP.get(t)).filter(Boolean);
      const counts = { eq: 0, bond: 0, comm: 0, crypto: 0 };
      const weighted = { eq: 0, bond: 0, comm: 0, crypto: 0 };
      let totalWeight = 0;
      items.forEach(e => {
        const w = Math.max(0, Number(state.weights[e.ticker]) || 0);
        totalWeight += w;
        if (e.category === 'fixed_income') { counts.bond++; weighted.bond += w; }
        else if (e.category === 'commodities_fx') { counts.comm++; weighted.comm += w; }
        else if (e.flags.includes('crypto_spot') || e.ticker === 'IBIT' || e.ticker === 'ETHA') { counts.crypto++; weighted.crypto += w; }
        else { counts.eq++; weighted.eq += w; }
      });
      const useWeights = totalWeight > 0;
      const denom = useWeights ? totalWeight : Math.max(1, items.length);
      const rawVals = useWeights
        ? [weighted.eq, weighted.bond, weighted.comm, weighted.crypto]
        : [counts.eq, counts.bond, counts.comm, counts.crypto];
      // Largest Remainder Method so integer percentages always sum to exactly 100%
      const rawPcts = rawVals.map(v => (v / denom) * 100);
      const floors = rawPcts.map(v => Math.floor(v));
      let rem = items.length > 0 ? 100 - floors.reduce((a, b) => a + b, 0) : 0;
      rawPcts.map((v, i) => ({ i, frac: v - floors[i] })).sort((a, b) => b.frac - a.frac).forEach(x => { if (rem > 0) { floors[x.i]++; rem--; } });
      const [pctEqInt, pctBondInt, pctCommInt, pctCryptoInt] = floors;
      const [pctEq, pctBond, pctComm, pctCrypto] = rawPcts;
      const maxAbsRet = Math.max(2, ...items.map(e => Math.abs(e.ret[state.holdingsHorizon] ?? 0)));
      const pq = state.holdingsPickerQuery.trim().toLowerCase();
      const pickerPool = SNAPSHOT.etfs.filter(e => !pq || e.ticker.toLowerCase().includes(pq) || e.name_zh.toLowerCase().includes(pq)).slice(0, 18);

      return `
        <section class="soft-card" style="padding:12px 16px;">
          <div class="sec-header" style="margin-bottom:8px;padding-bottom:8px;">
            <h2 class="sec-title">
              ${secIcon('tone-amber', '<path d="M12 3.2 14.7 8.7l6.1.88-4.4 4.28 1.04 6.04L12 17.05 6.56 19.9l1.04-6.04-4.4-4.28 6.1-.88L12 3.2Z" fill="currentColor" stroke="none"/>')}
              自选组合资产大类暴露 (${items.length} 只)
              <span class="badge-chip mono-num ${useWeights ? 'pill-up' : 'pill-neutral'}" style="font-size:10.5px;">
                ${useWeights ? `按目标权重 · 合计 ${totalWeight.toFixed(0)}%` : '按只数均分'}
              </span>
            </h2>
            <button type="button" class="btn-ghost" id="togglePickerBtn" style="height:31px;border-color:var(--brand-border);color:var(--brand);background:var(--brand-soft);">
              ${state.holdingsPickerOpen ? '收起管理与权重 ▲' : '+ 管理 / 权重配置'}
            </button>
          </div>
          <div class="exposure-bar" style="height:10px;" aria-label="资产类别比例条">
            ${pctEq > 0 ? `<div style="width:${pctEq.toFixed(1)}%;background:#10B981;" title="权益类 ${pctEqInt}%"></div>` : ''}
            ${pctBond > 0 ? `<div style="width:${pctBond.toFixed(1)}%;background:#3B82F6;" title="债券利率 ${pctBondInt}%"></div>` : ''}
            ${pctComm > 0 ? `<div style="width:${pctComm.toFixed(1)}%;background:#F59E0B;" title="大宗商品 ${pctCommInt}%"></div>` : ''}
            ${pctCrypto > 0 ? `<div style="width:${pctCrypto.toFixed(1)}%;background:#8B5CF6;" title="数字资产 ${pctCryptoInt}%"></div>` : ''}
          </div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:7px;font-size:12px;color:var(--text-secondary);">
            <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#10B981;margin-right:6px;"></span>权益 ${counts.eq} 只 (${pctEqInt}%)</span>
            <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#3B82F6;margin-right:6px;"></span>债券 ${counts.bond} 只 (${pctBondInt}%)</span>
            <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#F59E0B;margin-right:6px;"></span>商品外汇 ${counts.comm} 只 (${pctCommInt}%)</span>
            <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#8B5CF6;margin-right:6px;"></span>数字资产 ${counts.crypto} 只 (${pctCryptoInt}%)</span>
          </div>
          ${state.holdingsPickerOpen ? `
            <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--divider);display:flex;flex-direction:column;gap:12px;">
              <div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
                  <span style="font-size:12px;font-weight:700;color:var(--text-primary);">可选目标权重 %（填写任意一项即按真实资金权重计算暴露）</span>
                  ${useWeights ? `<button type="button" class="btn-ghost" id="clearWeightsBtn" style="height:25px;padding:0 9px;font-size:11px;">清空权重</button>` : ''}
                </div>
                <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:7px;">
                  ${items.map(e => {
                    const wVal = state.weights[e.ticker] ?? '';
                    return `
                      <label style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 9px;border-radius:10px;background:var(--bg-card-soft);border:1px solid var(--divider);font-size:12px;">
                        <span class="mono-num" style="font-weight:800;">${e.ticker}</span>
                        <span style="display:inline-flex;align-items:center;gap:4px;">
                          <input type="number" min="0" max="100" step="1" data-weight-input="${e.ticker}" value="${wVal}" placeholder="0"
                            style="width:54px;height:26px;padding:0 6px;border-radius:7px;border:1px solid var(--border-strong);background:#FFFFFF;text-align:right;font-family:var(--font-mono);font-size:12px;" />
                          <span style="font-size:11px;color:var(--text-muted);">%</span>
                        </span>
                      </label>
                    `;
                  }).join('')}
                </div>
              </div>
              <div>
                <input type="text" id="holdingsPickerInput" value="${esc(state.holdingsPickerQuery)}" placeholder="输入代码或中文名快速增删 (如 SMH、XLC、IBIT)..."
                  style="width:100%;max-width:380px;height:34px;padding:0 13px;border-radius:99px;background:var(--bg-card-soft);border:1px solid var(--border-strong);font-size:12.5px;margin-bottom:8px;" />
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                  ${pickerPool.map(e => {
                    const inList = state.watchlist.includes(e.ticker);
                    return `<button type="button" class="filter-pill ${inList ? 'active' : ''}" data-toggle-watch="${e.ticker}">${inList ? '✓' : '+'} <span class="mono-num">${e.ticker}</span> ${esc(e.name_zh)}</button>`;
                  }).join('')}
                </div>
              </div>
            </div>
          ` : ''}
        </section>

        <section class="soft-card" style="padding:14px 18px;">
          <div class="sec-header" style="margin-bottom:8px;padding-bottom:8px;">
            <h2 class="sec-title">
              ${secIcon('tone-blue', '<rect x="4" y="13" width="4" height="7" rx="1.2" fill="currentColor" fill-opacity="0.35" stroke="none"/><rect x="10" y="8" width="4" height="12" rx="1.2" fill="currentColor" fill-opacity="0.65" stroke="none"/><rect x="16" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none"/>')}
              自选周期收益横向对比
            </h2>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <span class="mono-num hide-on-mobile" style="font-size:11px;color:var(--text-muted);">← 负收益 | 0% | 正收益 →</span>
              <div class="seg-control">
                ${['1d', '5d', '1m', 'ytd'].map(h => `<button type="button" class="seg-btn ${state.holdingsHorizon === h ? 'active' : ''}" data-hold-horizon="${h}">${h.toUpperCase()}</button>`).join('')}
              </div>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            ${items.slice().sort((a, b) => (b.ret[state.holdingsHorizon] ?? 0) - (a.ret[state.holdingsHorizon] ?? 0)).map(e => {
              const val = e.ret[state.holdingsHorizon] ?? 0;
              const halfPct = Math.max(2.5, (Math.abs(val) / maxAbsRet) * 48);
              const col = dirColorHex(val);
              const barStyle = val >= 0
                ? `left:50%;width:${halfPct.toFixed(1)}%;border-radius:0 99px 99px 0;`
                : `right:50%;width:${halfPct.toFixed(1)}%;border-radius:99px 0 0 99px;`;
              return `
                <div class="comp-bar-row">
                  <button type="button" data-open-etf="${e.ticker}" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;display:flex;align-items:center;gap:7px;min-width:0;">
                    <span class="mono-num" style="font-weight:800;font-size:13px;width:44px;flex-shrink:0;">${e.ticker}</span>
                    <span style="font-size:12px;color:var(--text-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(e.name_zh)}</span>
                  </button>
                  <div class="diverge-track">
                    <div class="diverge-zero-line"></div>
                    <div style="position:absolute;top:1px;bottom:1px;${barStyle}background:${col};opacity:0.78;transition:width 240ms ease;"></div>
                  </div>
                  <span class="mono-num ${dirClass(val)}" style="text-align:right;font-weight:700;font-size:12.5px;">${fmtPct(val)}</span>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <section class="core-grid">
          ${items.map(e => {
            const closes = (HISTORY.series[e.ticker]?.c || []).slice(-30);
            const pos52 = (e.valuation.pos_52w * 100).toFixed(0);
            const cm = CATEGORY_META[e.category];
            return `
              <article class="soft-card interactive-card core-card ${cm.tint}" data-open-etf="${e.ticker}" tabindex="0" role="button">
                <div class="core-card-top">
                  <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                    <span class="ticker-tile ${cm.tone}">${e.ticker}</span>
                    <div style="min-width:0;">
                      <div style="display:flex;align-items:center;gap:6px;">
                        <span class="mono-num" style="font-size:15px;font-weight:800;">${e.ticker}</span>
                        <span style="font-size:12.5px;color:var(--text-secondary);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(e.name_zh)}</span>
                      </div>
                      <div style="font-size:11px;color:var(--text-muted);">${cm.short}</div>
                    </div>
                  </div>
                  <button type="button" class="remove-watch-x" data-remove-watch="${e.ticker}" title="移出自选 ${e.ticker}" aria-label="移出自选 ${e.ticker}">✕</button>
                </div>
                <div class="core-price-row">
                  <span class="mono-num" style="font-size:20px;font-weight:800;">${fmtPrice(e.price)}</span>
                  <span class="badge-chip mono-num ${dirPillClass(e.ret['1d'])}">${fmtPct(e.ret['1d'])}</span>
                </div>
                <div class="core-spark-wrap">${getSparklineSvg(closes, e.ret['1d'], 'hold-' + e.ticker, 48)}</div>
                <div class="core-meta-row mono-num">
                  <span>52W 水位 ${pos52}%</span>
                  <span>200MA <strong class="${dirClass(e.valuation.ma200_dev)}">${fmtPct(e.valuation.ma200_dev)}</strong></span>
                </div>
              </article>
            `;
          }).join('')}
        </section>
      `;
    }

    // =========================================================================
    // VIEW 4: VALUATION POOL
    // =========================================================================
    function renderValuation() {
      const all = SNAPSHOT.etfs;
      const oversoldSet = new Set(all.filter(e => e.valuation.rsi_14 < 35).map(e => e.ticker));
      const goldenAllSet = new Set(all.filter(e => e.valuation.dd_52w <= -10 && e.valuation.rsi_14 < 45).map(e => e.ticker));
      const bullSet = new Set(all.filter(e => e.valuation.trend_state === 'bull' && e.valuation.ma200_dev > 0).map(e => e.ticker));
      const cOversold = oversoldSet.size, cGolden = goldenAllSet.size;
      const cGoldenExcl = Array.from(goldenAllSet).filter(t => !oversoldSet.has(t)).length;
      const cBull = bullSet.size;
      const cBullExcl = Array.from(bullSet).filter(t => !oversoldSet.has(t) && !goldenAllSet.has(t)).length;
      const cOther = all.length - new Set([...oversoldSet, ...goldenAllSet, ...bullSet]).size;

      const presets = [
        { id: 'all', label: `全部 (${all.length})` },
        { id: 'golden_pit', label: `黄金坑 (${cGolden})` },
        { id: 'oversold', label: `超卖关注 (${cOversold})` },
        { id: 'strong_bull', label: `强势多头 (${cBull})` },
        { id: 'low_band', label: '低位蓄势 (52W<40%)' },
        { id: 'income', label: '红利现金流' }
      ];
      const q = state.valQuery.trim().toLowerCase();
      let filtered = all.filter(e => {
        if (state.valCategory !== 'all' && e.category !== state.valCategory) return false;
        if (state.valPreset === 'golden_pit' && !(e.valuation.dd_52w <= -10 && e.valuation.rsi_14 < 45)) return false;
        if (state.valPreset === 'oversold' && !(e.valuation.rsi_14 < 35)) return false;
        if (state.valPreset === 'strong_bull' && !(e.valuation.trend_state === 'bull' && e.valuation.ma200_dev > 0)) return false;
        if (state.valPreset === 'low_band' && !(e.valuation.pos_52w * 100 < 40)) return false;
        if (state.valPreset === 'income' && !(e.category === 'factors_dividend' || e.flags.includes('high_dividend') || e.flags.includes('covered_call_income'))) return false;
        if (q && !(e.ticker.toLowerCase().includes(q) || e.name_zh.toLowerCase().includes(q))) return false;
        return true;
      });
      const getSortVal = e => {
        if (state.valSortKey === 'pos_52w') return e.valuation.pos_52w ?? 999;
        if (state.valSortKey === 'ma200_dev') return e.valuation.ma200_dev ?? -999;
        if (state.valSortKey === 'rsi_14') return e.valuation.rsi_14 ?? 999;
        if (state.valSortKey === '1d') return e.ret['1d'] ?? -999;
        if (state.valSortKey === 'ytd') return e.ret.ytd ?? -999;
        return e.valuation.dd_52w ?? 999;
      };
      filtered.sort((a, b) => state.valSortAsc ? getSortVal(a) - getSortVal(b) : getSortVal(b) - getSortVal(a));
      const shown = filtered.slice(0, state.valLimit);
      const hasMore = shown.length < filtered.length;
      const trendTag = ts => ts === 'bull' ? '<span class="badge-chip pill-up">多头</span>' : ts === 'bear' ? '<span class="badge-chip pill-down">空头</span>' : '<span class="badge-chip pill-neutral">震荡</span>';

      return `
        <section class="soft-card" style="padding:18px;">
          <div class="sec-header">
            <h2 class="sec-title">
              ${secIcon('tone-violet', '<path d="M4 5h16l-6 7v6l-4 2v-8L4 5z" fill="currentColor" fill-opacity="0.16"/>')}
              全市场 128 只 ETF 估值水位分布
            </h2>
            <span class="mono-num badge-chip pill-blue">命中 ${filtered.length} / ${all.length}</span>
          </div>
          <div class="exposure-bar" style="height:13px;">
            <div style="width:${(cOversold/all.length*100).toFixed(1)}%;background:#EF4444;" title="超卖: ${cOversold}只"></div>
            <div style="width:${(cGoldenExcl/all.length*100).toFixed(1)}%;background:#F59E0B;" title="其余黄金坑: ${cGoldenExcl}只"></div>
            <div style="width:${(cBullExcl/all.length*100).toFixed(1)}%;background:#10B981;" title="强势多头: ${cBullExcl}只"></div>
            <div style="width:${(cOther/all.length*100).toFixed(1)}%;background:#CBD5E1;" title="中性震荡: ${cOther}只"></div>
          </div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:10px;font-size:12px;color:var(--text-secondary);">
            <span><span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:#EF4444;margin-right:5px;"></span>超卖 (RSI&lt;35): <strong class="mono-num">${cOversold}</strong></span>
            <span><span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:#F59E0B;margin-right:5px;"></span>黄金坑 (不含超卖 / 总${cGolden}): <strong class="mono-num">${cGoldenExcl}</strong></span>
            <span><span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:#10B981;margin-right:5px;"></span>强势多头: <strong class="mono-num">${cBullExcl}</strong></span>
            <span><span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:#CBD5E1;margin-right:5px;"></span>中性震荡: <strong class="mono-num">${cOther}</strong></span>
          </div>
        </section>

        <section class="soft-card" style="padding:15px 18px;display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${presets.map(p => `<button type="button" class="filter-pill ${state.valPreset === p.id ? 'active' : ''}" data-val-preset="${p.id}">${p.label}</button>`).join('')}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" id="valSearchInput" value="${esc(state.valQuery)}" placeholder="过滤代码或中文名..."
              style="flex:1;min-width:160px;height:36px;padding:0 13px;border-radius:99px;background:var(--bg-card-soft);border:1px solid var(--border-subtle);font-size:12.5px;" />
            <select id="valCatSelect" aria-label="资产分类过滤"
              style="height:36px;padding:0 12px;border-radius:99px;background:var(--bg-card-soft);border:1px solid var(--border-subtle);font-size:12.5px;">
              <option value="all">全部分类 (8类)</option>
              ${Object.entries(CATEGORY_META).map(([cid, cm]) => `<option value="${cid}" ${state.valCategory === cid ? 'selected' : ''}>${cm.name}</option>`).join('')}
            </select>
          </div>
        </section>

        <section class="soft-card" style="padding:16px;">
          <div class="table-wrap desktop-only">
            <table class="data-table">
              <thead>
                <tr>
                  <th>代码 / 名称</th><th>分类</th>
                  <th data-val-sort="1d">1D 涨跌 ${state.valSortKey==='1d'?(state.valSortAsc?'↑':'↓'):''}</th>
                  <th data-val-sort="dd_52w">52W 回撤 ${state.valSortKey==='dd_52w'?(state.valSortAsc?'↑':'↓'):''}</th>
                  <th data-val-sort="pos_52w">52W 水位 ${state.valSortKey==='pos_52w'?(state.valSortAsc?'↑':'↓'):''}</th>
                  <th data-val-sort="ma200_dev">200MA 偏离 ${state.valSortKey==='ma200_dev'?(state.valSortAsc?'↑':'↓'):''}</th>
                  <th data-val-sort="rsi_14">RSI-14 ${state.valSortKey==='rsi_14'?(state.valSortAsc?'↑':'↓'):''}</th>
                  <th>趋势</th>
                  <th data-val-sort="ytd">YTD ${state.valSortKey==='ytd'?(state.valSortAsc?'↑':'↓'):''}</th>
                </tr>
              </thead>
              <tbody>
                ${shown.map(e => `
                  <tr data-open-etf="${e.ticker}" style="cursor:pointer;">
                    <td><strong class="mono-num">${e.ticker}</strong><span style="color:var(--text-secondary);margin-left:6px;">${esc(e.name_zh)}</span></td>
                    <td style="color:var(--text-muted);">${CATEGORY_META[e.category].short}</td>
                    <td class="mono-num ${dirClass(e.ret['1d'])}" style="font-weight:700;">${fmtPct(e.ret['1d'])}</td>
                    <td class="mono-num" style="color:${e.valuation.dd_52w <= -20 ? '#B45309' : 'var(--text-secondary)'};font-weight:600;">${fmtPct(e.valuation.dd_52w)}</td>
                    <td class="mono-num">${(e.valuation.pos_52w * 100).toFixed(0)}%</td>
                    <td class="mono-num ${dirClass(e.valuation.ma200_dev)}">${fmtPct(e.valuation.ma200_dev)}</td>
                    <td class="mono-num" style="color:${e.valuation.rsi_14 < 35 ? '#DC2626' : e.valuation.rsi_14 > 70 ? '#059669' : 'var(--text-primary)'};font-weight:700;">${e.valuation.rsi_14.toFixed(1)}</td>
                    <td>${trendTag(e.valuation.trend_state)}</td>
                    <td class="mono-num ${dirClass(e.ret.ytd)}">${fmtPct(e.ret.ytd)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="val-mobile-cards">
            ${shown.map(e => `
              <div class="list-row" style="flex-direction:column;align-items:stretch;gap:6px;" data-open-etf="${e.ticker}" tabindex="0" role="button">
                <div style="display:flex;align-items:center;justify-content:space-between;">
                  <div><strong class="mono-num" style="font-size:14px;">${e.ticker}</strong><span style="font-size:12.5px;color:var(--text-secondary);margin-left:5px;">${esc(e.name_zh)}</span></div>
                  <span class="badge-chip mono-num ${dirPillClass(e.ret['1d'])}">${fmtPct(e.ret['1d'])}</span>
                </div>
                <div class="mono-num" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;font-size:11.5px;color:var(--text-muted);">
                  <span>回撤 <strong style="color:var(--text-primary);">${fmtPct(e.valuation.dd_52w)}</strong></span>
                  <span>RSI <strong style="color:var(--text-primary);">${e.valuation.rsi_14.toFixed(1)}</strong></span>
                  <span>200MA <strong class="${dirClass(e.valuation.ma200_dev)}">${fmtPct(e.valuation.ma200_dev)}</strong></span>
                </div>
              </div>
            `).join('')}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-top:12px;flex-wrap:wrap;gap:8px;">
            <span class="mono-num" style="font-size:12px;color:var(--text-muted);">当前展示 ${shown.length} / ${filtered.length} 只</span>
            <div style="display:flex;gap:8px;">
              ${hasMore ? `<button type="button" class="btn-ghost" id="valLoadMoreBtn">展开更多 (+20)</button>` : ''}
              ${hasMore ? `<button type="button" class="btn-ghost" id="valShowAllBtn">显示全部 ${filtered.length} 只</button>` : ''}
            </div>
          </div>
        </section>
      `;
    }

    // =========================================================================
    // VIEW 5: MACRO & NEWS
    // =========================================================================
    function renderFlowBarSvg(series, labelKey, valKey, uid) {
      const W = 420, H = 136, padL = 8, padR = 8, padT = 16, padB = 22;
      const plotH = H - padT - padB, midY = padT + plotH * 0.55;
      const maxAbs = Math.max(10, ...series.map(d => Math.abs(d[valKey])));
      const barW = Math.max(12, Math.floor((W - padL - padR) / series.length) - 6);
      const gid = uid.replace(/[^a-zA-Z0-9]/g, '');
      const posHex = state.convention === 'cn' ? '#E06B6F' : '#2EAD7B';
      const negHex = state.convention === 'cn' ? '#2EAD7B' : '#E06B6F';
      return `
        <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="${uid} 资金流柱图">
          <defs>
            <linearGradient id="fbPos-${gid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${posHex}" stop-opacity="0.88"/>
              <stop offset="100%" stop-color="${posHex}" stop-opacity="0.52"/>
            </linearGradient>
            <linearGradient id="fbNeg-${gid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${negHex}" stop-opacity="0.55"/>
              <stop offset="100%" stop-color="${negHex}" stop-opacity="0.88"/>
            </linearGradient>
          </defs>
          <line x1="${padL}" y1="${midY}" x2="${W - padR}" y2="${midY}" stroke="#CBD5E1" stroke-width="1.2"/>
          ${series.map((d, i) => {
            const val = d[valKey];
            const x = padL + i * ((W - padL - padR) / series.length) + 3;
            const barH = Math.max(3, (Math.abs(val) / maxAbs) * (plotH * 0.48));
            const y = val >= 0 ? midY - barH : midY;
            const fill = val >= 0 ? `url(#fbPos-${gid})` : `url(#fbNeg-${gid})`;
            const lbl = String(d[labelKey]).slice(5);
            return `
              <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${barH.toFixed(1)}" rx="4" fill="${fill}"/>
              <text x="${(x + barW / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="#64748B" class="mono-num">${lbl}</text>
            `;
          }).join('')}
        </svg>
      `;
    }

    function renderMacro() {
      const reg = SNAPSHOT.market_regime;
      const vix = reg.indices.find(i => i.ticker === '^VIX');
      const tnx = reg.indices.find(i => i.ticker === '^TNX');
      const irx = reg.indices.find(i => i.ticker === '^IRX');
      const fredCards = reg.macro_series.map(m => {
        const chg = m.chg_5d ?? 0, unit = m.unit === '%' ? '%' : '';
        let toneCls = 'pill-neutral', chgText = `5D ${chg >= 0 ? '+' : ''}${chg.toFixed(2)}${unit}`;
        if (m.id === 'hy_oas') toneCls = chg <= 0 ? 'pill-up' : 'pill-down';
        else if (m.id === 'nfci') { toneCls = m.value < 0 ? 'pill-up' : 'pill-down'; chgText = m.value < 0 ? '金融条件宽松' : '金融条件收紧'; }
        else if (m.id === 't10y2y') toneCls = m.value > 0 ? 'pill-blue' : 'pill-amber';
        else toneCls = chg > 0 ? 'pill-amber' : 'pill-cyan';
        return `
          <div class="soft-card fred-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span class="mono-num" style="font-size:11.5px;font-weight:800;color:#2563EB;">${m.fred_id}</span>
              <span class="badge-chip mono-num ${toneCls}" style="font-size:10.5px;">${chgText}</span>
            </div>
            <div style="font-size:12.8px;font-weight:700;color:var(--text-primary);">${esc(m.name_zh)}</div>
            <div class="mono-num" style="font-size:21px;font-weight:800;">${m.value.toFixed(2)}${unit}</div>
            <div style="font-size:11px;color:var(--text-muted);line-height:1.45;">${MACRO_DESCS[m.id] || ''}</div>
          </div>
        `;
      });

      const eighthSlot = `
        <div class="soft-card fred-card" style="background:linear-gradient(145deg,#EFF6FF 0%,#ECFDF5 100%);border-color:#BFDBFE;">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <span class="mono-num" style="font-size:11px;font-weight:800;color:#1D4ED8;">MACRO-ASSET MAP</span>
            <span class="badge-chip pill-up">利率-估值映射</span>
          </div>
          <div style="font-size:13px;font-weight:700;color:#0F172A;">高名义利率 + 宽松信用</div>
          <div style="font-size:11.5px;color:#334155;line-height:1.5;">
            实际利率 <strong class="mono-num">2.86%</strong> 压制黄金久期，但 HY OAS <strong class="mono-num">3.71%</strong> 与 NFCI <strong class="mono-num">-0.43</strong> 维持信用宽松，支撑美股盈利修复。
          </div>
        </div>
      `;

      const iciHist = SNAPSHOT.aux_flows?.ici_weekly?.history_4w || [];
      const iciLatest = iciHist[iciHist.length - 1] || {};
      const btcFlow = SNAPSHOT.aux_flows?.farside?.btc || { flow_1d: 0, flow_5d: 0, series_10d: [] };
      const ethFlow = SNAPSHOT.aux_flows?.farside?.eth || { flow_1d: 0, flow_5d: 0, series_10d: [] };
      const newsList = state.newsOnlyLinked ? SNAPSHOT.news.filter(n => n.tickers && n.tickers.length > 0) : SNAPSHOT.news;

      return `
        <div class="fred-grid">
          <div class="soft-card fred-card tint-emerald">
            <div style="display:flex;align-items:center;gap:10px;">${secIcon('tone-emerald', '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>')}<span style="font-size:12.5px;color:var(--text-secondary);font-weight:700;">^VIX 恐慌指数</span></div>
            <div class="mono-num" style="font-size:23px;font-weight:800;">${vix.value.toFixed(2)}</div>
            <span class="mono-num dir-up" style="font-size:12px;font-weight:700;">${fmtPct(vix.chg_pct)} · 正常区间</span>
          </div>
          <div class="soft-card fred-card tint-amber">
            <div style="display:flex;align-items:center;gap:10px;">${secIcon('tone-amber', '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>')}<span style="font-size:12.5px;color:var(--text-secondary);font-weight:700;">^TNX 10Y 美债</span></div>
            <div class="mono-num" style="font-size:23px;font-weight:800;">${tnx.value.toFixed(2)}%</div>
            <span class="mono-num" style="font-size:12px;font-weight:700;color:#B45309;">+${tnx.chg_bp.toFixed(1)}bp</span>
          </div>
          <div class="soft-card fred-card tint-blue">
            <div style="display:flex;align-items:center;gap:10px;">${secIcon('tone-blue', '<rect x="3" y="4" width="18" height="16" rx="2" fill="currentColor" fill-opacity="0.22"/><path d="M7 12h10"/>')}<span style="font-size:12.5px;color:var(--text-secondary);font-weight:700;">^IRX 3M 美债</span></div>
            <div class="mono-num" style="font-size:23px;font-weight:800;">${irx.value.toFixed(2)}%</div>
            <span class="mono-num" style="font-size:12px;color:var(--text-secondary);">+${irx.chg_bp.toFixed(1)}bp</span>
          </div>
          <div class="soft-card fred-card tint-cyan">
            <div style="display:flex;align-items:center;gap:10px;">${secIcon('tone-cyan', '<path d="M12 20V10"/><path d="M18 20V4"/><path d="M6 20v-4"/>')}<span style="font-size:12.5px;color:var(--text-secondary);font-weight:700;">10Y-3M 期限利差</span></div>
            <div class="mono-num" style="font-size:23px;font-weight:800;color:#0284C7;">+${reg.spread_10y_3m_pct.toFixed(2)}%</div>
            <span style="font-size:12px;color:var(--text-muted);">曲线正斜率</span>
          </div>
        </div>

        <section class="soft-card" style="padding:12px 16px;">
          <div class="sec-header" style="margin-bottom:6px;padding-bottom:7px;">
            <h2 class="sec-title">${secIcon('tone-blue', '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" fill="currentColor" fill-opacity="0.16"/>')}AI 宏观点评与流动性诊断</h2>
            <span class="badge-chip pill-blue">FRED 7/7 实时同步</span>
          </div>
          <p style="margin:0;font-size:12.5px;color:var(--text-secondary);line-height:1.55;">${esc(SNAPSHOT.ai_brief.macro_commentary)}</p>
        </section>

        <section>
          <div class="sec-header-plain" style="margin-bottom:7px;">
            <h2 class="sec-title">${secIcon('tone-cyan', '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.14"/><path d="M3.6 9h16.8M3.6 15h16.8"/>')}FRED 宏观利率与信用 8 格矩阵</h2>
            <span style="font-size:12px;color:var(--text-muted);">7 项核心 FRED 锚 + 利率估值映射摘要</span>
          </div>
          <div class="fred-grid">${fredCards.join('')}${eighthSlot}</div>
        </section>

        <div class="dual-col-grid">
          <section class="soft-card" style="padding:18px;">
            <div class="sec-header">
              <h2 class="sec-title">${secIcon('tone-emerald', '<path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7" rx="1"/><rect x="13" y="6" width="3" height="11" rx="1"/>')}ICI 周度基金资金流 (USD M)</h2>
              <span class="mono-num ${dirClass(iciLatest.total ?? 0)}" style="font-size:12px;font-weight:700;">最新净流 ${iciLatest.total != null ? (iciLatest.total > 0 ? '+' : '') + Number(iciLatest.total).toLocaleString() + 'M' : '--'}</span>
            </div>
            ${iciHist.length ? renderFlowBarSvg(iciHist, 'week_ending', 'total', 'ICI周度净流入') : '<div style="padding:28px 0;text-align:center;color:var(--text-muted);font-size:12px;">暂无 ICI 周度流向数据</div>'}
            <div style="font-size:11.5px;color:var(--text-muted);margin-top:8px;">截至 ${esc(String(iciLatest.week_ending || '--').slice(5))}：美股本地权益 <strong class="mono-num ${dirClass(iciLatest.domestic_equity ?? 0)}">${iciLatest.domestic_equity != null ? (iciLatest.domestic_equity > 0 ? '+' : '') + Number(iciLatest.domestic_equity).toLocaleString() + 'M' : '--'}</strong> · 国际权益 <strong class="mono-num ${dirClass(iciLatest.world_equity ?? 0)}">${iciLatest.world_equity != null ? (iciLatest.world_equity > 0 ? '+' : '') + Number(iciLatest.world_equity).toLocaleString() + 'M' : '--'}</strong></div>
          </section>

          <section class="soft-card" style="padding:18px;">
            <div class="sec-header">
              <h2 class="sec-title">${secIcon('tone-amber', '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.16"/><path d="M9 9h5a2 2 0 0 1 0 4H9v4"/>')}Farside 加密现货 ETF 10 日流向</h2>
              <span class="mono-num" style="font-size:12px;color:#0891B2;font-weight:700;">BTC +${btcFlow.flow_1d}M / ETH +${ethFlow.flow_1d}M</span>
            </div>
            ${renderFlowBarSvg(btcFlow.series_10d, 'date', 'total', 'BTC现货ETF流向')}
            <div style="font-size:11.5px;color:var(--text-muted);margin-top:8px;">12-18 单日：<strong class="mono-num">IBIT +18.6M</strong> 领衔转正 · ETH 现货 5 日累计 <strong class="mono-num dir-up">+${ethFlow.flow_5d}M</strong></div>
          </section>
        </div>

        <section class="soft-card" style="padding:18px;">
          <div class="sec-header">
            <h2 class="sec-title">${secIcon('tone-blue', '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Z" fill="currentColor" fill-opacity="0.14"/><path d="M10 7h8M10 11h8M10 15h5"/>')}Finnhub 华尔街快讯 (${newsList.length} / ${SNAPSHOT.news.length})</h2>
            <label style="display:inline-flex;align-items:center;gap:7px;font-size:12.5px;cursor:pointer;color:var(--text-secondary);font-weight:600;">
              <input type="checkbox" id="newsLinkedToggle" ${state.newsOnlyLinked ? 'checked' : ''} style="accent-color:#2563EB;width:15px;height:15px;" />
              仅看关联 ETF 资讯
            </label>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${newsList.map(n => `
              <div class="list-row" style="flex-direction:column;align-items:stretch;gap:4px;cursor:default;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <span class="mono-num" style="font-size:11px;color:var(--text-muted);">${n.id} · ${esc(n.source)} · ${esc((n.published_at || '').slice(0, 16).replace('T', ' '))}</span>
                  <div style="display:flex;gap:4px;flex-wrap:wrap;">
                    ${n.tickers.length > 0 ? n.tickers.map(tk => `<button type="button" class="ticker-chip" data-open-etf="${tk}">$${tk}</button>`).join('') : `<span style="font-size:10.5px;color:var(--text-muted);">宏观泛资讯</span>`}
                  </div>
                </div>
                <div style="font-size:13px;color:var(--text-primary);font-weight:600;">${esc(n.title_zh || n.title)}</div>
              </div>
            `).join('')}
          </div>
        </section>
      `;
    }

    // =========================================================================
    // MODALS: ETF DRAWER (Multi-Period 3M/1Y/3Y/5Y/ALL + Lazy 10Y History), SEARCH
    // =========================================================================
    const LONG_HISTORY_CACHE = new Map();

    function getFallbackEmbeddedPoints(ticker) {
      const ser = HISTORY.series[ticker];
      if (!ser || !ser.c) return [];
      const out = [];
      for (let i = 0; i < ser.c.length; i++) {
        const c = ser.c[i];
        const d = HISTORY.dates[i];
        if (d && c !== null && c !== undefined) out.push([d, c]);
      }
      return out;
    }

    function ensureLongHistory(ticker) {
      if (LONG_HISTORY_CACHE.has(ticker)) return LONG_HISTORY_CACHE.get(ticker);
      const entry = { status: 'loading', points: getFallbackEmbeddedPoints(ticker) };
      LONG_HISTORY_CACHE.set(ticker, entry);
      const qv = BUILD_HASH ? `?v=${encodeURIComponent(BUILD_HASH)}` : '';
      fetch(`${DATA_BASE}history/tickers/${encodeURIComponent(ticker)}.json${qv}`)
        .then(r => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(data => {
          if (data && Array.isArray(data.points) && data.points.length > 0) {
            LONG_HISTORY_CACHE.set(ticker, { status: 'ok', points: data.points });
          } else {
            LONG_HISTORY_CACHE.set(ticker, { status: 'fallback', points: getFallbackEmbeddedPoints(ticker) });
          }
          if (state.drawerTicker === ticker) renderEtfDrawer();
        })
        .catch(() => {
          LONG_HISTORY_CACHE.set(ticker, { status: 'fallback', points: getFallbackEmbeddedPoints(ticker) });
          if (state.drawerTicker === ticker) renderEtfDrawer();
        });
      return entry;
    }

    function computeHybridMa200(points) {
      const n = points.length;
      if (n === 0) return [];
      const ts = points.map(p => Date.parse(p[0] + 'T00:00:00Z'));
      const firstTs = ts[0];
      const dayMs = 86400000;
      const winDays = 285; // ~200 trading days across both weekly and daily segments
      const minSpanDays = 220;
      const ma = new Array(n).fill(null);
      let left = 0, sum = 0;
      for (let i = 0; i < n; i++) {
        sum += points[i][1];
        while (left < i && (ts[i] - ts[left]) / dayMs > winDays) {
          sum -= points[left][1];
          left++;
        }
        const span = (ts[i] - firstTs) / dayMs;
        const cnt = i - left + 1;
        if (span >= minSpanDays && cnt >= 25) {
          ma[i] = Number((sum / cnt).toFixed(2));
        }
      }
      return ma;
    }

    function sliceDrawerSeries(ticker, horizon) {
      const entry = ensureLongHistory(ticker);
      const allPts = entry.points || [];
      if (allPts.length === 0) return { entry, pts: [], ma200: [], stats: null };
      const allMa = entry.status === 'ok'
        ? computeHybridMa200(allPts)
        : (HISTORY.series[ticker]?.m || []).slice(-allPts.length);

      const lastTs = Date.parse(allPts[allPts.length - 1][0] + 'T00:00:00Z');
      const dayMs = 86400000;
      const daysMap = { '3M': 92, '1Y': 366, '3Y': 1096, '5Y': 1827, 'ALL': 99999 };
      const limitDays = daysMap[horizon] ?? 366;

      let startIdx = 0;
      if (horizon !== 'ALL') {
        for (let i = 0; i < allPts.length; i++) {
          const dt = Date.parse(allPts[i][0] + 'T00:00:00Z');
          if ((lastTs - dt) / dayMs <= limitDays) { startIdx = i; break; }
        }
      }
      const pts = allPts.slice(startIdx);
      const ma200 = allMa.slice(startIdx);
      const closes = pts.map(p => p[1]);
      const firstC = closes[0], lastC = closes[closes.length - 1];
      const periodRet = firstC > 0 ? ((lastC / firstC) - 1) * 100 : 0;
      let peak = closes[0], maxDd = 0, minC = closes[0], maxC = closes[0];
      for (const c of closes) {
        if (c > peak) peak = c;
        const dd = peak > 0 ? ((c - peak) / peak) * 100 : 0;
        if (dd < maxDd) maxDd = dd;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
      const posPct = maxC > minC ? ((lastC - minC) / (maxC - minC)) * 100 : 50;
      return {
        entry,
        pts,
        ma200,
        stats: { periodRet, maxDd, posPct, firstDate: pts[0][0], lastDate: pts[pts.length - 1][0] }
      };
    }

    function buildDrawerChartSvg(ticker, pts, ma200, showMa200) {
      if (!pts || pts.length < 2) return '';
      const closes = pts.map(p => p[1]);
      const dates = pts.map(p => p[0]);
      const W = 460, H = 190, padL = 54, padR = 12, padT = 14, padB = 24;
      const validMa = showMa200 ? ma200.filter(v => v !== null && v !== undefined) : [];
      const allVals = closes.concat(validMa);
      const min = Math.min(...allVals) * 0.992, max = Math.max(...allVals) * 1.008, span = max - min || 1;
      const pw = W - padL - padR, ph = H - padT - padB;
      const toXY = (val, i, total) => [padL + (i / Math.max(1, total - 1)) * pw, padT + ph - ((val - min) / span) * ph];
      const cPts = closes.map((v, i) => toXY(v, i, closes.length));
      const lineD = cPts.map((p, i) => (i === 0 ? 'M' : 'L') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
      const areaD = lineD + ` L${cPts[cPts.length-1][0].toFixed(1)},${padT+ph} L${cPts[0][0].toFixed(1)},${padT+ph} Z`;
      let maD = '';
      if (showMa200 && ma200.length === closes.length && validMa.length > 1) {
        const mPts = [];
        ma200.forEach((v, i) => { if (v !== null && v !== undefined) mPts.push(toXY(v, i, closes.length)); });
        maD = mPts.map((p, idx) => (idx === 0 ? 'M' : 'L') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
      }
      const stroke = dirColorHex(closes[closes.length - 1] - closes[0]);
      const midVal = (min + max) / 2;
      return `
        <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="${ticker} 多周期历史走势">
          <defs>
            <linearGradient id="drwGrad-${ticker}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${stroke}" stop-opacity="0.20"/>
              <stop offset="100%" stop-color="${stroke}" stop-opacity="0.01"/>
            </linearGradient>
          </defs>
          <line x1="${padL}" y1="${padT}" x2="${W-padR}" y2="${padT}" stroke="#E2E8F0" stroke-dasharray="3 3"/>
          <line x1="${padL}" y1="${padT + ph/2}" x2="${W-padR}" y2="${padT + ph/2}" stroke="#E2E8F0" stroke-dasharray="3 3"/>
          <line x1="${padL}" y1="${padT + ph}" x2="${W-padR}" y2="${padT + ph}" stroke="#CBD5E1"/>
          <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9.5" fill="#64748B" class="mono-num">$${max.toFixed(1)}</text>
          <text x="${padL - 6}" y="${padT + ph/2 + 3}" text-anchor="end" font-size="9.5" fill="#64748B" class="mono-num">$${midVal.toFixed(1)}</text>
          <text x="${padL - 6}" y="${padT + ph}" text-anchor="end" font-size="9.5" fill="#64748B" class="mono-num">$${min.toFixed(1)}</text>
          <path d="${areaD}" fill="url(#drwGrad-${ticker})"/>
          ${maD ? `<path d="${maD}" fill="none" stroke="#D97706" stroke-width="1.7" stroke-dasharray="4 3"/>` : ''}
          <path d="${lineD}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
          <text x="${padL}" y="${H - 6}" font-size="9.5" fill="#64748B" class="mono-num">${dates[0] || ''}</text>
          <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="9.5" fill="#64748B" class="mono-num">${dates[dates.length - 1] || ''}</text>
        </svg>
      `;
    }

    function renderEtfDrawer() {
      const backdrop = document.getElementById('etfDrawer'), panel = document.getElementById('etfDrawerPanel');
      if (!state.drawerTicker) { backdrop.classList.remove('open'); panel.innerHTML = ''; return; }
      const e = ETF_MAP.get(state.drawerTicker);
      if (!e) return;
      backdrop.classList.add('open');
      const inWatch = state.watchlist.includes(e.ticker);
      const rrg = e.rrg?.rrg_eligible ? e.rrg : null;
      const qm = rrg ? QUAD_META[rrg.quadrant] : null, pqm = rrg ? QUAD_META[rrg.prev_quadrant] : null;
      const linkedNews = SNAPSHOT.news.filter(n => n.tickers.includes(e.ticker));
      const { entry, pts, ma200, stats } = sliceDrawerSeries(e.ticker, state.drawerHorizon);
      const horizons = [
        { id: '3M', label: '3M' },
        { id: '1Y', label: '1Y' },
        { id: '3Y', label: '3Y' },
        { id: '5Y', label: '5Y' },
        { id: 'ALL', label: '全部' }
      ];

      panel.innerHTML = `
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;border-bottom:1px solid var(--divider);padding-bottom:14px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="mono-num" style="font-size:20px;font-weight:800;">${e.ticker}</span>
              <span style="font-size:15px;font-weight:700;color:var(--text-secondary);">${esc(e.name_zh)}</span>
              <span class="badge-chip pill-blue">${CATEGORY_META[e.category].short}</span>
            </div>
            <div style="display:flex;align-items:baseline;gap:10px;margin-top:6px;">
              <span class="mono-num" style="font-size:26px;font-weight:800;">${fmtPrice(e.price)}</span>
              <span class="badge-chip mono-num ${dirPillClass(e.ret['1d'])}">${fmtPct(e.ret['1d'])}</span>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn-ghost" data-toggle-watch="${e.ticker}">${inWatch ? '★ 已自选' : '☆ 加自选'}</button>
            <button type="button" class="btn-ghost" id="closeDrawerBtn" aria-label="关闭详情抽屉">✕</button>
          </div>
        </div>
        ${rrg ? `
          <div style="padding:11px 13px;border-radius:13px;background:${qm.softBg};border:1px solid ${qm.border};display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div>
              <div style="font-size:11px;color:var(--text-muted);">RRG 相对轮动象限 (相对 SPY)</div>
              <div style="font-size:13.5px;font-weight:700;color:${qm.cssVar};">${rrg.quadrant !== rrg.prev_quadrant ? `${pqm.label} → ${qm.label} (跨象限跃迁)` : `${qm.label} · ${qm.en}`}</div>
            </div>
            <div class="mono-num" style="font-size:12px;color:var(--text-secondary);font-weight:600;">RS ${rrg.tail[rrg.tail.length-1].rs.toFixed(2)} · Mom ${rrg.tail[rrg.tail.length-1].mom.toFixed(2)}</div>
          </div>
        ` : ''}
        <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;">
          ${['1d', '5d', '1m', '3m', 'ytd', '1y'].map(h => `
            <div style="padding:8px 4px;border-radius:10px;background:var(--bg-card-soft);border:1px solid var(--divider);text-align:center;">
              <div style="font-size:10px;color:var(--text-muted);font-weight:600;">${h.toUpperCase()}</div>
              <div class="mono-num ${dirClass(e.ret[h])}" style="font-size:12px;font-weight:700;">${fmtPct(e.ret[h])}</div>
            </div>
          `).join('')}
        </div>
        <div style="padding:13px;border-radius:14px;background:var(--bg-card-soft);border:1px solid var(--divider);display:flex;flex-direction:column;gap:9px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div class="seg-control" role="group" aria-label="多周期切换">
              ${horizons.map(h => `<button type="button" class="seg-btn ${state.drawerHorizon === h.id ? 'active' : ''}" data-drawer-horizon="${h.id}" style="padding:3px 9px;font-size:11px;">${h.label}</button>`).join('')}
            </div>
            <label style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:700;color:#B45309;cursor:pointer;user-select:none;">
              <input type="checkbox" id="drawerMa200Toggle" ${state.drawerShowMa200 ? 'checked' : ''} style="accent-color:#D97706;width:14px;height:14px;" />
              200MA 均线
            </label>
          </div>
          ${stats ? `
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
              <div style="padding:7px 9px;border-radius:9px;background:#FFFFFF;border:1px solid var(--divider);">
                <div style="font-size:10px;color:var(--text-muted);">${state.drawerHorizon === 'ALL' ? '全周期' : state.drawerHorizon} 区间涨跌</div>
                <div class="mono-num ${dirClass(stats.periodRet)}" style="font-size:13.5px;font-weight:800;">${fmtPct(stats.periodRet)}</div>
              </div>
              <div style="padding:7px 9px;border-radius:9px;background:#FFFFFF;border:1px solid var(--divider);">
                <div style="font-size:10px;color:var(--text-muted);">区间最大回撤</div>
                <div class="mono-num dir-down" style="font-size:13.5px;font-weight:800;">${fmtPct(stats.maxDd, false)}</div>
              </div>
              <div style="padding:7px 9px;border-radius:9px;background:#FFFFFF;border:1px solid var(--divider);">
                <div style="font-size:10px;color:var(--text-muted);">周期水位分位</div>
                <div class="mono-num" style="font-size:13.5px;font-weight:800;color:#2563EB;">${stats.posPct.toFixed(1)}%</div>
              </div>
            </div>
          ` : ''}
          ${buildDrawerChartSvg(e.ticker, pts, ma200, state.drawerShowMa200)}
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:10.5px;color:var(--text-muted);">
            <span>${entry.status === 'ok' ? `混合颗粒度已加载 (${pts.length} 点 · 近1年日线/前期周线)` : entry.status === 'loading' ? '正在懒加载 10 年历史数据...' : '离线单文件兜底模式（近 90D）'}</span>
            <span class="mono-num">${stats ? `${stats.firstDate} ~ ${stats.lastDate}` : ''}</span>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
          <div style="padding:10px;border-radius:11px;background:var(--bg-card-soft);border:1px solid var(--divider);"><div style="font-size:11px;color:var(--text-muted);">52W 回撤</div><div class="mono-num" style="font-size:14.5px;font-weight:700;">${fmtPct(e.valuation.dd_52w)}</div></div>
          <div style="padding:10px;border-radius:11px;background:var(--bg-card-soft);border:1px solid var(--divider);"><div style="font-size:11px;color:var(--text-muted);">52W 水位</div><div class="mono-num" style="font-size:14.5px;font-weight:700;">${(e.valuation.pos_52w * 100).toFixed(1)}%</div></div>
          <div style="padding:10px;border-radius:11px;background:var(--bg-card-soft);border:1px solid var(--divider);"><div style="font-size:11px;color:var(--text-muted);">200MA 偏离</div><div class="mono-num ${dirClass(e.valuation.ma200_dev)}" style="font-size:14.5px;font-weight:700;">${fmtPct(e.valuation.ma200_dev)}</div></div>
          <div style="padding:10px;border-radius:11px;background:var(--bg-card-soft);border:1px solid var(--divider);"><div style="font-size:11px;color:var(--text-muted);">RSI-14</div><div class="mono-num" style="font-size:14.5px;font-weight:700;">${e.valuation.rsi_14.toFixed(1)}</div></div>
          <div style="padding:10px;border-radius:11px;background:var(--bg-card-soft);border:1px solid var(--divider);"><div style="font-size:11px;color:var(--text-muted);">相对量比</div><div class="mono-num" style="font-size:14.5px;font-weight:700;color:#0891B2;">${e.volume_flow.rvol.toFixed(2)}x</div></div>
          <div style="padding:10px;border-radius:11px;background:var(--bg-card-soft);border:1px solid var(--divider);"><div style="font-size:11px;color:var(--text-muted);">日成交额</div><div class="mono-num" style="font-size:14.5px;font-weight:700;">${fmtDollarVol(e.volume_flow.dollar_vol)}</div></div>
        </div>
        <div>
          <div style="font-size:13px;font-weight:700;margin-bottom:8px;">关联快讯 (${linkedNews.length})</div>
          ${linkedNews.length === 0 ? `<div style="padding:16px 14px;border-radius:12px;background:#F8FAFC;border:1px dashed #CBD5E1;font-size:12px;color:var(--text-muted);text-align:center;">今日暂无直接标注 ${e.ticker} 的华尔街快讯</div>` : linkedNews.map(n => `
            <div style="padding:10px 12px;border-radius:11px;background:var(--bg-card-soft);border:1px solid var(--divider);margin-bottom:6px;font-size:12.5px;">
              <div style="font-size:10.5px;color:var(--text-muted);margin-bottom:3px;">${esc(n.source)} · ${esc((n.published_at || '').slice(0, 16).replace('T', ' '))}</div>
              <div style="font-weight:600;">${esc(n.title_zh || n.title)}</div>
            </div>
          `).join('')}
        </div>
      `;
    }

    let searchOpen = false, searchQuery = '';
    function renderSearchModal() {
      const modal = document.getElementById('searchModal'), panel = document.getElementById('searchModalPanel');
      if (!searchOpen) { modal.classList.remove('open'); return; }
      modal.classList.add('open');
      const q = searchQuery.trim().toLowerCase();
      const hits = SNAPSHOT.etfs.filter(e => !q || e.ticker.toLowerCase().includes(q) || e.name_zh.toLowerCase().includes(q) || CATEGORY_META[e.category].name.toLowerCase().includes(q)).slice(0, 14);
      panel.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;">
          <strong style="font-size:15.5px;">全局检索 · 128 只美股 ETF</strong>
          <button type="button" class="btn-ghost" id="closeSearchBtn" style="height:30px;">关闭</button>
        </div>
        <input type="text" id="cmdSearchInput" value="${esc(searchQuery)}" placeholder="输入代码 (SPY/XLK/GRID)、中文名或分类..."
          style="width:100%;height:42px;padding:0 14px;border-radius:12px;background:var(--bg-card-soft);border:1px solid var(--border-strong);font-size:13.5px;margin-bottom:10px;" />
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
          <button type="button" class="filter-pill" data-search-tag="黄金坑" style="font-size:11.5px;padding:4px 10px;">黄金坑</button>
          <button type="button" class="filter-pill" data-search-tag="放量" style="font-size:11.5px;padding:4px 10px;">放量异动</button>
          <button type="button" class="filter-pill" data-search-tag="领涨" style="font-size:11.5px;padding:4px 10px;">领涨行业</button>
          <button type="button" class="filter-pill" data-search-tag="超卖" style="font-size:11.5px;padding:4px 10px;">超卖关注</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:340px;overflow-y:auto;">
          ${hits.map(e => `
            <div class="list-row" data-search-pick="${e.ticker}" tabindex="0" role="button">
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="mono-num" style="font-weight:800;width:54px;">${e.ticker}</span>
                <span style="font-weight:600;">${esc(e.name_zh)}</span>
                <span style="font-size:11px;color:var(--text-muted);">${CATEGORY_META[e.category].short}</span>
              </div>
              <div style="display:flex;align-items:center;gap:10px;" class="mono-num">
                <span>${fmtPrice(e.price)}</span>
                <span class="${dirClass(e.ret['1d'])}" style="font-weight:700;">${fmtPct(e.ret['1d'])}</span>
              </div>
            </div>
          `).join('')}
        </div>
      `;
      const inp = document.getElementById('cmdSearchInput');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }

    // =========================================================================
    // RENDER & EVENT WIRING
    // =========================================================================
    function renderAll() {
      if (!SNAPSHOT) return;
      document.documentElement.setAttribute('data-convention', state.convention);
      document.getElementById('railWatchCount').textContent = String(state.watchlist.length);
      document.querySelectorAll('[data-tab]').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-tab') === state.tab));
      document.querySelectorAll('[data-conv]').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-conv') === state.convention));

      const vp = document.getElementById('mainViewport');
      if (state.tab === 'overview') vp.innerHTML = renderOverview();
      else if (state.tab === 'rotation') vp.innerHTML = renderRotation();
      else if (state.tab === 'holdings') vp.innerHTML = renderHoldings();
      else if (state.tab === 'valuation') vp.innerHTML = renderValuation();
      else if (state.tab === 'macro') vp.innerHTML = renderMacro();

      bindDynamicEvents();
      renderEtfDrawer();
    }

    function bindDynamicEvents() {
      document.querySelectorAll('[data-chip-ticker]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const t = btn.getAttribute('data-chip-ticker');
          if (ETF_MAP.has(t)) {
            state.drawerTicker = t;
            renderEtfDrawer();
          }
        });
      });
      document.querySelectorAll('[data-open-etf]').forEach(el => {
        el.addEventListener('click', e => {
          if (e.target.closest('[data-remove-watch]')) return;
          state.drawerTicker = el.getAttribute('data-open-etf');
          renderEtfDrawer();
        });
      });
      document.querySelectorAll('[data-jump-tab]').forEach(el => {
        el.addEventListener('click', () => { state.tab = el.getAttribute('data-jump-tab'); renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      });
      const qHead = document.querySelector('[data-action="toggle-quad"]');
      if (qHead) qHead.addEventListener('click', () => { state.quadWitchingOpen = !state.quadWitchingOpen; renderAll(); });

      document.querySelectorAll('[data-rot-group]').forEach(b => b.addEventListener('click', () => { state.rotGroup = b.getAttribute('data-rot-group'); state.rotQuadFilter = 'all'; state.rotFocusTicker = null; renderAll(); }));
      document.querySelectorAll('[data-rot-scheme]').forEach(b => b.addEventListener('click', () => { state.rotScheme = b.getAttribute('data-rot-scheme'); renderAll(); }));
      document.querySelectorAll('[data-rot-quad]').forEach(b => b.addEventListener('click', () => { state.rotQuadFilter = b.getAttribute('data-rot-quad'); renderAll(); }));
      document.querySelectorAll('[data-heat-horizon]').forEach(b => b.addEventListener('click', () => { state.heatHorizon = b.getAttribute('data-heat-horizon'); renderAll(); }));
      document.querySelectorAll('[data-anom-filter]').forEach(b => b.addEventListener('click', () => { state.anomalyFilter = b.getAttribute('data-anom-filter'); renderAll(); }));

      function updateCompassFocusPreview(tk) {
        const svgHost = document.getElementById('compassSvgHost'), cardHost = document.getElementById('focusCardHost');
        if (!svgHost || !cardHost) return;
        const groupEtfs = SNAPSHOT.etfs.filter(e => e.rrg_group === state.rotGroup && e.rrg?.rrg_eligible && e.rrg.tail?.length > 0);
        const effTicker = tk || state.rotFocusTicker;
        const focusEtf = effTicker ? groupEtfs.find(e => e.ticker === effTicker) || null : null;
        svgHost.innerHTML = buildPolarCompassSvg(groupEtfs, focusEtf?.ticker || null, state.rotQuadFilter);
        cardHost.innerHTML = renderFocusAnalysisCard(focusEtf, groupEtfs);
        bindCompassHosts();
      }
      function bindCompassHosts() {
        document.querySelectorAll('#compassSvgHost [data-compass-ticker], #focusCardHost [data-focus-ticker], #focusCardHost [data-open-etf]').forEach(el => {
          if (el.hasAttribute('data-open-etf')) { el.addEventListener('click', () => { state.drawerTicker = el.getAttribute('data-open-etf'); renderEtfDrawer(); }); return; }
          el.addEventListener('click', () => {
            const tk = el.getAttribute('data-compass-ticker') || el.getAttribute('data-focus-ticker');
            state.rotFocusTicker = (state.rotFocusTicker === tk && !el.hasAttribute('data-focus-ticker')) ? null : (tk || null);
            state.rotHoverTicker = null; renderAll();
          });
          if (el.hasAttribute('data-compass-ticker')) {
            el.addEventListener('mouseenter', () => { const tk = el.getAttribute('data-compass-ticker'); if (state.rotHoverTicker !== tk) { state.rotHoverTicker = tk; updateCompassFocusPreview(tk); } });
          }
        });
      }
      bindCompassHosts();
      const svgHostEl = document.getElementById('compassSvgHost');
      if (svgHostEl) svgHostEl.addEventListener('mouseleave', () => { if (state.rotHoverTicker) { state.rotHoverTicker = null; updateCompassFocusPreview(null); } });
      document.querySelectorAll('[data-pulse-ticker]').forEach(el => {
        el.addEventListener('click', () => { const tk = el.getAttribute('data-pulse-ticker'); state.rotFocusTicker = state.rotFocusTicker === tk ? null : (tk || null); state.rotHoverTicker = null; renderAll(); });
        el.addEventListener('mouseenter', () => { const tk = el.getAttribute('data-pulse-ticker'); if (state.rotHoverTicker !== tk) { state.rotHoverTicker = tk; updateCompassFocusPreview(tk); } });
        el.addEventListener('mouseleave', () => { if (state.rotHoverTicker) { state.rotHoverTicker = null; updateCompassFocusPreview(null); } });
      });

      const pickerBtn = document.getElementById('togglePickerBtn');
      if (pickerBtn) pickerBtn.addEventListener('click', () => { state.holdingsPickerOpen = !state.holdingsPickerOpen; renderAll(); });
      const clearWBtn = document.getElementById('clearWeightsBtn');
      if (clearWBtn) clearWBtn.addEventListener('click', () => { state.weights = {}; saveWeights(state.weights); renderAll(); });
      document.querySelectorAll('[data-weight-input]').forEach(inp => {
        inp.addEventListener('change', e => {
          const tk = inp.getAttribute('data-weight-input');
          const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
          if (v > 0) state.weights[tk] = v; else delete state.weights[tk];
          saveWeights(state.weights);
              });
      });
      const pickerInp = document.getElementById('holdingsPickerInput');
      if (pickerInp) pickerInp.addEventListener('input', e => { state.holdingsPickerQuery = e.target.value; renderAll(); const ni = document.getElementById('holdingsPickerInput'); if (ni) { ni.focus(); ni.setSelectionRange(ni.value.length, ni.value.length); } });
      document.querySelectorAll('[data-hold-horizon]').forEach(b => b.addEventListener('click', () => { state.holdingsHorizon = b.getAttribute('data-hold-horizon'); renderAll(); }));
      document.querySelectorAll('[data-remove-watch]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); state.watchlist = state.watchlist.filter(x => x !== b.getAttribute('data-remove-watch')); saveWatchlist(state.watchlist); renderAll(); }));
      document.querySelectorAll('[data-toggle-watch]').forEach(b => b.addEventListener('click', () => { const tk = b.getAttribute('data-toggle-watch'); state.watchlist = state.watchlist.includes(tk) ? state.watchlist.filter(x => x !== tk) : [...state.watchlist, tk]; saveWatchlist(state.watchlist); renderAll(); }));

      document.querySelectorAll('[data-val-preset]').forEach(b => b.addEventListener('click', () => { state.valPreset = b.getAttribute('data-val-preset'); state.valLimit = 20; renderAll(); }));
      const valSearch = document.getElementById('valSearchInput');
      if (valSearch) valSearch.addEventListener('input', e => { state.valQuery = e.target.value; state.valLimit = 20; renderAll(); const nv = document.getElementById('valSearchInput'); if (nv) { nv.focus(); nv.setSelectionRange(nv.value.length, nv.value.length); } });
      const valCat = document.getElementById('valCatSelect');
      if (valCat) valCat.addEventListener('change', e => { state.valCategory = e.target.value; state.valLimit = 20; renderAll(); });
      document.querySelectorAll('[data-val-sort]').forEach(th => th.addEventListener('click', () => {
        const k = th.getAttribute('data-val-sort');
        if (state.valSortKey === k) state.valSortAsc = !state.valSortAsc;
        else { state.valSortKey = k; state.valSortAsc = (k === 'dd_52w' || k === 'rsi_14' || k === 'pos_52w'); }
          }));
      const lmBtn = document.getElementById('valLoadMoreBtn'); if (lmBtn) lmBtn.addEventListener('click', () => { state.valLimit += 20; renderAll(); });
      const saBtn = document.getElementById('valShowAllBtn'); if (saBtn) saBtn.addEventListener('click', () => { state.valLimit = 999; renderAll(); });
      const newsToggle = document.getElementById('newsLinkedToggle');
      if (newsToggle) newsToggle.addEventListener('change', e => { state.newsOnlyLinked = e.target.checked; renderAll(); });
    }

    document.getElementById('etfDrawer').addEventListener('click', e => {
      if (e.target.id === 'etfDrawer' || e.target.id === 'closeDrawerBtn') { state.drawerTicker = null; renderEtfDrawer(); return; }
      const dh = e.target.closest('[data-drawer-horizon]'); if (dh) { state.drawerHorizon = dh.getAttribute('data-drawer-horizon'); renderEtfDrawer(); return; }
      const tw = e.target.closest('[data-toggle-watch]'); if (tw) { const tk = tw.getAttribute('data-toggle-watch'); state.watchlist = state.watchlist.includes(tk) ? state.watchlist.filter(x => x !== tk) : [...state.watchlist, tk]; saveWatchlist(state.watchlist); renderAll(); }
    });
    document.getElementById('etfDrawer').addEventListener('change', e => {
      if (e.target.id === 'drawerMa200Toggle') { state.drawerShowMa200 = e.target.checked; renderEtfDrawer(); }
    });
    document.getElementById('searchModal').addEventListener('click', e => {
      if (e.target.id === 'searchModal' || e.target.id === 'closeSearchBtn') { searchOpen = false; renderSearchModal(); return; }
      const pick = e.target.closest('[data-search-pick]'); if (pick) { searchOpen = false; renderSearchModal(); state.drawerTicker = pick.getAttribute('data-search-pick'); renderEtfDrawer(); return; }
      const tag = e.target.closest('[data-search-tag]'); if (tag) {
        const t = tag.getAttribute('data-search-tag'); searchOpen = false; renderSearchModal();
        if (t === '黄金坑') { state.tab = 'valuation'; state.valPreset = 'golden_pit'; renderAll(); }
        else if (t === '超卖') { state.tab = 'valuation'; state.valPreset = 'oversold'; renderAll(); }
        else if (t === '放量') { state.tab = 'rotation'; state.anomalyFilter = 'heavy_turnover'; renderAll(); }
        else if (t === '领涨') { state.tab = 'rotation'; state.rotQuadFilter = 'leading'; renderAll(); }
      }
    });
    document.getElementById('searchModal').addEventListener('input', e => { if (e.target.id === 'cmdSearchInput') { searchQuery = e.target.value; renderSearchModal(); } });
    document.getElementById('healthToggleBtn').addEventListener('click', () => {
      const card = document.getElementById('healthCard');
      const btn = document.getElementById('healthToggleBtn');
      const isOpen = card.classList.toggle('expanded');
      btn.setAttribute('aria-expanded', String(isOpen));
    });
    document.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => { state.tab = btn.getAttribute('data-tab'); renderAll(); window.scrollTo({ top: 0 }); }));
    document.querySelectorAll('[data-rail-jump]').forEach(el => el.addEventListener('click', () => { state.tab = el.getAttribute('data-rail-jump'); renderAll(); window.scrollTo({ top: 0 }); }));
    document.querySelectorAll('[data-rail-etf]').forEach(el => el.addEventListener('click', () => {
      const tk = el.getAttribute('data-rail-etf');
      if (ETF_MAP.has(tk)) { state.drawerTicker = tk; renderEtfDrawer(); }
    }));
    document.querySelectorAll('[data-conv]').forEach(btn => btn.addEventListener('click', () => { state.convention = btn.getAttribute('data-conv'); renderAll(); }));
    document.getElementById('railSearchBtn').addEventListener('click', () => { searchOpen = true; searchQuery = ''; renderSearchModal(); });
    document.getElementById('topbarSearchBtn').addEventListener('click', () => { searchOpen = true; searchQuery = ''; renderSearchModal(); });

    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchOpen = !searchOpen; renderSearchModal(); }
      else if (e.key === 'Escape') {
        if (searchOpen) { searchOpen = false; renderSearchModal(); }
        if (state.drawerTicker) { state.drawerTicker = null; renderEtfDrawer(); }
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (e.target && e.target.closest && e.target.closest('button, input, textarea, select, a')) return;
        const target = e.target && e.target.closest ? e.target.closest('[role="button"][tabindex="0"]') : null;
        if (target) { e.preventDefault(); target.click ? target.click() : target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); }
      }
    });

    let lastMobFlag = window.innerWidth <= 768;
    window.addEventListener('resize', () => {
      const nowMob = window.innerWidth <= 768;
      if (nowMob !== lastMobFlag) { lastMobFlag = nowMob; renderAll(); }
    });

    function syncLiveChrome() {
      const asOf = SNAPSHOT?.meta?.as_of_date || '--';
      const sessionTag = SNAPSHOT?.meta?.market_session === 'early_close' ? '提前收盘' : '收盘';
      const elSideDate = document.getElementById('sideCloseDate');
      const elSideTag = document.getElementById('sideCloseTag');
      const elMobDate = document.getElementById('mobCloseDate');
      const elMobTag = document.getElementById('mobCloseTag');
      if (elSideDate) elSideDate.textContent = asOf;
      if (elSideTag) elSideTag.textContent = sessionTag;
      if (elMobDate) elMobDate.textContent = asOf;
      if (elMobTag) elMobTag.textContent = sessionTag;

      const scoreTot = SNAPSHOT?.market_regime?.score?.total ?? 0;
      const scoreStr = `${scoreTot > 0 ? '+' : ''}${scoreTot}/5`;
      const ovBadge = document.querySelector('#railNav [data-tab="overview"] .rail-badge');
      if (ovBadge) ovBadge.textContent = scoreStr;
      const valBadge = document.querySelector('#railNav [data-tab="valuation"] .rail-badge');
      if (valBadge) valBadge.textContent = String(SNAPSHOT?.etfs?.length || 0);
      const macBadge = document.querySelector('#railNav [data-tab="macro"] .rail-badge');
      if (macBadge) macBadge.textContent = `${SNAPSHOT?.market_regime?.macro_series?.length || 0}+${SNAPSHOT?.news?.length || 0}`;

      // Dynamic Sidebar Market Pulse Card
      const pulseCard = document.querySelector('.rail-pulse-card');
      if (pulseCard && SNAPSHOT) {
        const vix = (SNAPSHOT.market_regime?.indices || []).find(i => i.ticker === '^VIX');
        const sectors = (SNAPSHOT.etfs || []).filter(e => e.rrg_group === 'sectors');
        const topSec = sectors.slice().sort((a, b) => (b.ret?.['1d'] ?? -999) - (a.ret?.['1d'] ?? -999))[0];
        const nonCash = (SNAPSHOT.etfs || []).filter(e => !(e.flags || []).includes('ultra_low_vol_cash'));
        const topVol = nonCash.slice().sort((a, b) => (b.volume_flow?.rvol ?? 0) - (a.volume_flow?.rvol ?? 0))[0];
        pulseCard.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:700;color:var(--text-primary);">
            <span>今日盘面速览</span>
            <span class="mono-num" style="font-size:10.5px;color:var(--text-muted);">${esc(asOf.slice(5))}</span>
          </div>
          <div class="rail-pulse-row" data-rail-jump="macro" title="跳转宏观资讯">
            <span style="color:var(--text-secondary);">VIX 恐慌锚</span>
            <span class="mono-num ${vix && vix.chg_pct <= 0 ? 'dir-up' : 'dir-down'}" style="font-weight:700;">${vix ? `${vix.value.toFixed(2)} · ${fmtPct(vix.chg_pct)}` : '--'}</span>
          </div>
          ${topSec ? `
            <div class="rail-pulse-row" data-rail-etf="${topSec.ticker}" title="点击查看 ${topSec.ticker} 详情">
              <span style="color:var(--text-secondary);">行业领涨</span>
              <span class="mono-num ${dirClass(topSec.ret['1d'])}" style="font-weight:700;">${topSec.ticker} ${fmtPct(topSec.ret['1d'])}</span>
            </div>
          ` : ''}
          ${topVol ? `
            <div class="rail-pulse-row" data-rail-etf="${topVol.ticker}" title="点击查看 ${topVol.ticker} 详情">
              <span style="color:var(--text-secondary);">放量异动</span>
              <span class="mono-num" style="font-weight:700;color:#0891B2;">${topVol.ticker} ${topVol.volume_flow.rvol.toFixed(2)}x</span>
            </div>
          ` : ''}
        `;
        pulseCard.querySelectorAll('[data-rail-jump]').forEach(el => el.addEventListener('click', () => { state.tab = el.getAttribute('data-rail-jump'); renderAll(); window.scrollTo({ top: 0 }); }));
        pulseCard.querySelectorAll('[data-rail-etf]').forEach(el => el.addEventListener('click', () => {
          const tk = el.getAttribute('data-rail-etf');
          if (ETF_MAP.has(tk)) { state.drawerTicker = tk; renderEtfDrawer(); }
        }));
      }

      // Dynamic 6-Source Data Health
      const dh = SNAPSHOT?.meta?.data_health;
      const healthGrid = document.querySelector('#healthCard .health-grid');
      if (dh && healthGrid) {
        const items = [
          { label: `行情 ${dh.quotes?.coverage || '131'}`, ok: dh.quotes?.status === 'ok' },
          { label: `FRED ${SNAPSHOT?.market_regime?.macro_series?.length || 7}/7`, ok: dh.macro?.status === 'ok' },
          { label: 'ICI 周流', ok: dh.flows_ici?.status === 'ok' },
          { label: 'Farside', ok: dh.flows_farside?.status === 'ok' },
          { label: `快讯 ${dh.news?.count ?? SNAPSHOT?.news?.length ?? 0}`, ok: dh.news?.status === 'ok' },
          { label: dh.ai?.status === 'ok' ? 'AI 同步' : 'AI 模板', ok: dh.ai?.status === 'ok' }
        ];
        healthGrid.innerHTML = items.map(it => `<div class="health-item"><span class="health-led" style="background:${it.ok ? '#10B981' : '#F59E0B'};"></span>${esc(it.label)}</div>`).join('');
      }
    }


  async function bootstrap() {
    try {
      const manRes = await fetch(`${DATA_BASE}manifest.json?ts=${Date.now()}`);
      if (!manRes.ok) throw new Error('manifest.json HTTP ' + manRes.status);
      const manifest = await manRes.json();
      BUILD_HASH = manifest.build_hash || '';
      const qv = BUILD_HASH ? `?v=${encodeURIComponent(BUILD_HASH)}` : '';

      const snapRes = await fetch(`${DATA_BASE}latest.json${qv}`);
      if (!snapRes.ok) throw new Error('latest.json HTTP ' + snapRes.status);
      SNAPSHOT = await snapRes.json();
      ETF_MAP = new Map((SNAPSHOT.etfs || []).map((e: any) => [e.ticker, e]));
      state.watchlist = loadWatchlist();
      syncLiveChrome();
      renderAll();

      // Hydrate all 9 1Y group history packs in background for sparklines + drawer fallback
      const groups: string[] = manifest.history_groups || [
        'us_broad', 'us_sectors', 'factors_dividend', 'fixed_income',
        'commodities_fx', 'global_intl', 'us_subsectors', 'themes_crypto', 'watchlist_extra'
      ];
      const packs = await Promise.all(
        groups.map(g =>
          fetch(`${DATA_BASE}history/${g}.json${qv}`)
            .then(r => (r.ok ? r.json() : null))
            .catch(() => null)
        )
      );
      const mergedSeries: Record<string, any> = {};
      let dates: string[] = [];
      for (const pk of packs) {
        if (!pk) continue;
        if (!dates.length && Array.isArray(pk.dates)) dates = pk.dates;
        if (pk.series) {
          for (const [tk, s] of Object.entries<any>(pk.series)) {
            mergedSeries[tk] = { c: s.close || [], m: s.ma200 || [] };
          }
        }
      }
      HISTORY = { dates, series: mergedSeries };
      renderAll();
    } catch (err: any) {
      const vp = document.getElementById('mainViewport');
      if (vp) {
        vp.innerHTML = `<div class="soft-card" style="padding:24px;text-align:center;color:#DC2626;">数据加载失败：${esc(err?.message || String(err))}</div>`;
      }
    }
  }

  bootstrap();
}
