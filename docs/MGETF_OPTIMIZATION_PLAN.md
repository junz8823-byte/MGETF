# MGETF 美股核心 ETF 监控看板 — 项目搭建前深度优化方案（v2.0.1 架构加固与实现就绪定稿）

> **版本定位**：本文档为 **路线 B（满血功能 + 纯 GitHub Pages 全家桶）** 的最终施工蓝图（SSOT），在 v2.0 架构加固版基础上进一步合入了搭建前终审的 **5 项工程微调**（去除 `yfinance[repair]` 200MB 重依赖、简化 `data-state` 月度归 1 备份标签机制、闭环 `08:37` 全量/局部补洞与僵尸标的排除、锁定 `google-genai` 现代 `interactions` API、补全 `market_regime` 缺失计分与 `stale_tickers.pool` 字段），达到 **“零猜测直接照图施工”** 标准。

---

## 一、 核心设计定案总览（已冻结需求）

| 决策维度 | 最终定案 | 关键加固要点（v2.0.1） |
| --- | --- | --- |
| **产品定位** | **三合一全覆盖**：跨资产宏观研究 + 板块轮动/放量异动催化 + 中长线定投估值（52W 回撤/200MA/水位/趋势/RSI） | `market_regime` 确定性 5 项打分规则（缺失项计 0 分），前后端口径 100% 统一 |
| **信息架构** | **总览首页 + 3 视角 Tab**（`总览` / `宏观跨资产` / `轮动与异动` / `定投估值池`） | 自选速览条上提首屏；全端 HTML/CSS Grid 热力表 + 移动端 RRG 禁缩放与象限榜 |
| **终端与视觉** | **桌面与手机并重 + 深色金融专业风**（默认暗色，支持切亮色 + 美绿/中红一键瞬切） | 双正交 CSS 语义令牌驱动按需 ECharts 瞬切；数字强制 `tabular-nums`；协同 `ui-ux-pro-max` 与 `impeccable` 视觉标准 |
| **标的观察池** | **120 核心 ETF（零重复）+ 8 个人定投扩展 + 3 外置现货指数 = 131 标的** | 8 只扩展池配齐中文名与真实 `category`；`top_holdings` 仅精编 L2/L7/L8 核心 25~30 只防腐烂 |
| **数据与容错** | **满血免费 Key（Gemini + FRED + Finnhub）与零 Key 全自动降级并存** | 精确区分 `healthy` / `zero_key_ok` / `degraded`；Gemini 锁定 `google-genai` `interactions` API，移除废弃采样参数并分离主备配置 |
| **资金流模块** | **量价异动雷达为主轨 + ICI 周度大类 & Farside 加密日流向为辅（Best-Effort 隔离）** | 辅轨彻底与主线解耦，绝不触发行情重跑，也不拉低 `overall` 健康度 |
| **历史与自选** | **滚动 60 交易日（~3 自然月）完整快照回看** + **本地 `localStorage` 自选 JSON 导入导出** | 写死 60 日双写/裁剪规范与 `mgetf_prefs_v1` 导入校验上限（≤40 只）；无外部消息推送 |
| **单标的详情** | 全局 `EtfDrawer` 内置 **近 1 年收盘价 + 200MA + 成交量图**（按 9 组懒加载） | 共享 `dates[]` 强制按日期字典重索引防错位；历史回看隐藏最新 `high_52w` 防 Y 轴压扁 |
| **托管与排程** | **纯 GitHub Pages 全家桶**（Public 仓 + `actions/deploy-pages` + 可回滚 `data-state`）<br>周二~周六 **07:23 BJT 主跑 + 08:37 BJT 局部补跑** | 日常普通增量 commit（随时 `git revert`），月度超 25 commit 先打 `backup-prev-month` 标签再 3 行 orphan 归 1；`queue: max` 防顶掉任务；末班失败必 `exit 1` 告警；前端加 `schema_version` 守卫防 600s 缓存撕裂 |

---

## 二、 系统架构与纯 GitHub Pages 全家桶工程拓扑

### 1. 双分支 + 四 Workflow 协作流转

全项目完全收口在 **GitHub 单一平台**（Public 仓库享无限免费 Actions 分钟数；API Keys 全部加密存于 GitHub Secrets；个人自选存于本地浏览器 `localStorage` 完全私有）。

- **`main` 分支**：100% 干净源码与配置（`config/`、`pipeline/`、`web/`、`.github/workflows/`、`docs/`），永不提交每日数据。
- **`data-state` 分支（日常增量可回滚 + 月度备份标签归 1）**：
  - 日常使用**普通增量 commit** 推送至 `data-state`（Git pack 仅存差异，一个月 ~22 个 commit 总量 < 25 MB），任何异常随时 `git revert` 救回。
  - 每月 1 日（仅当 `git rev-list --count HEAD > 25` 时），在确认快照完好后，先打覆写式备份标签 `git tag -f backup-prev-month HEAD && git push --force origin refs/tags/backup-prev-month`，再以标准 3 行 `git checkout --orphan tmp && git commit -m "chore: monthly compact" && git push --force origin tmp:data-state` 将分支历史归 1，零第三方工具、兼顾 O(1) 体积与安全兜底。
  - **冷启动与防清零双重守卫**：仅当 `git ls-remote --exit-code --heads origin data-state` 明确返回退出码 `2`（分支不存在）时才允许冷启动初始化；若网络 503/超时拉取失败则**立即 `exit 1` 中止**。推送前强制断言 `len(new_archives) >= min(prev_archives, 59)`。
- **发布通道**：Repo Settings → Pages → Source 选择 **GitHub Actions**，通过官方 `actions/upload-pages-artifact` + `actions/deploy-pages` 原子发布。

### 2. 四 Workflow 精确排程、权限、并发与防踩坑规范

> **UTC 跨日星期铁律**：北京时间 `07:23` 对应 UTC 前一日 `23:23`（周二~周六 BJT = UTC `1-5`）；`08:37 BJT` 对应 UTC `00:37`（UTC `2-6`）。
> **Concurrency 语法铁律**：使用 `queue: max` 时**严禁同时写 `cancel-in-progress: true`**（会引发 GitHub Actions YAML 校验错误）。

| Workflow | 精确触发器 | `permissions`（最小权限） | 核心机制与边界守卫 |
| --- | --- | --- | --- |
| `ci.yml` | `push` / `pull_request` (`main`) | `contents: read` | 运行 `pytest`（数学精度/NaN/零 Key 降级/Interactions 参数单测）+ 3 份 Schema 校验（含 `web/mock-data/`）+ `tsc --noEmit` + `vite build` |
| `daily-pipeline.yml` | `23 23 * * 1-5`（07:23 BJT）<br>`37 0 * * 2-6`（08:37 BJT）<br>`workflow_dispatch`（参数：`date`, `force`, `skip_ai`） | `contents: write`<br>`pages: write`<br>`id-token: write`<br>(`environment: github-pages`) | ① `concurrency: { group: github-pages-deploy, queue: max }`；<br>② 按 `github.event.schedule == '37 0 * * 2-6'` 自动传 `--is-final-attempt`；<br>③ **08:37 双模式门控**：若线上 `as_of_date != target_trade_date`（07:23 漏跑或未结算）→ 走**完整全量模式**；若当日 `latest.json` 已存在，仅当存在 `stale_days <= 5` 缺口 / `ai.status == "fallback_template_error"` / 滞后 `aux_flows` 时进入**局部补洞模式**（只重抓缺口标的并纯内存重算 `etfs[]`/排序/`market_regime`/`data_health`/对应 `history/<group>.json`/`archive`/`manifest.build_hash`，严禁重抓已成功标的，且 `delisted_or_suspended` 僵尸标的与 `flows_farside` 单独滞后永不触发全池行情重跑），并断言 `new_fresh_count >= prev_fresh_count`；<br>④ 可选 Secrets：`GEMINI_API_KEY`、`FRED_API_KEY`、`FINNHUB_API_KEY`；可选 Vars：`GEMINI_PRIMARY_MODEL`、`GEMINI_FALLBACK_MODEL` |
| `deploy-web.yml` | `push` (`main`, paths: `web/**`, `config/**`) | `contents: read`<br>`pages: write`<br>`id-token: write`<br>(`environment: github-pages`) | 共用 `concurrency: { group: github-pages-deploy, queue: max }`；安全拉取 `data-state` 最新 `public_data/*` 覆盖写入 `web/dist/data/`（仅当 `ls-remote` 退出码 2 确认无 `data-state` 分支时才回退 `web/mock-data/`），自动注入 `VITE_BASE_PATH="/${{ github.event.repository.name }}/"` |
| `keepalive.yml` | `13 1 1,15 * *`（每月 1/15 号 UTC 01:13） | `actions: write` | 显式传 `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}` 与 `GH_REPO: ${{ github.repository }}`，执行 `gh workflow enable daily-pipeline.yml` 与 `gh workflow enable keepalive.yml`；配合 `.github/dependabot.yml` 月度 PR 形成双保险 |

### 3. 纯 GitHub Pages 边界硬坑解法
1. **子路径与零 404 路由**：`vite.config.ts` 动态读取 `base: process.env.VITE_BASE_PATH ?? './'`；全站数据请求严格走 `${import.meta.env.BASE_URL}data/...`；`web/public/.nojekyll` 占位；采用原生 URL Query 状态机（`?tab=overview|macro|rotation|valuation&date=YYYY-MM-DD&ticker=XLK`）。
2. **数据 0 秒缓存穿透 + `index.html` 600 秒跨版本撕裂防护**：先以 `cache: "no-store"` + `?v=${Date.now()}` 拉取 `manifest.json`（~0.8 KB gzip），校验 `schema_version` Major 与前端 `SUPPORTED_SCHEMA_MAJOR`，不匹配时弹友好横幅一键 `window.location.reload()`；后续大文件均挂 `?v=${manifest.build_hash}`。
3. **轻量化依赖铁律**：不缓存 `web/dist`；不装 `pyarrow`；**不装 `yfinance[repair]`**（避免拉入 ~200MB 的 `scipy + scikit-learn`）。

---

## 三、 131 只定稿监控观察池（120 核心 + 8 扩展 + 3 指数）

### 1. 120 只核心 ETF 分层清单（L1~L8，零同指数重复）

| 分层 (`category`) | 数量 | 标的清单：`Ticker (中文简称 \| rrg_group \| 静态 flags)` |
| --- | :---: | --- |
| **L1 美股宽基与广度**<br>`us_broad` | **10** | `SPY` (标普500 \| `null` \| `benchmark`)、`QQQ` (纳指100 \| `style_breadth`)、`DIA` (道指30 \| `style_breadth`)、`XLG` (标普前50超大盘 \| `style_breadth`)、`RSP` (标普500等权 \| `style_breadth`)、`QQQE` (纳指100等权 \| `null`)、`IJH` (标普400中盘 \| `style_breadth`)、`IWM` (罗素2000小盘 \| `style_breadth`)、`IJR` (标普600盈利小盘 \| `null`)、`IWC` (罗素微盘 \| `null`) |
| **L2 11大一级行业**<br>`us_sectors` | **11** | `XLK` (科技)、`XLF` (金融)、`XLV` (医疗)、`XLE` (能源)、`XLY` (可选消费)、`XLP` (必选消费)、`XLI` (工业)、`XLB` (材料)、`XLU` (公用事业)、`XLRE` (房地产)、`XLC` (通讯) —— **全员 `rrg_group: sectors`** |
| **L3 风格因子与红利**<br>`factors_dividend` | **14** | `VUG` (大盘成长 \| `style_breadth`)、`VTV` (大盘价值 \| `style_breadth`)、`IWO` (小盘成长 \| `style_breadth`)、`IWN` (小盘价值 \| `style_breadth`)、`MTUM` (动量 \| `style_breadth`)、`QUAL` (质量 \| `style_breadth`)、`USMV` (低波防御 \| `style_breadth`)、`SPHB` (高贝塔 \| `style_breadth`)、`SCHD` (优质红利100 \| `style_breadth` \| `high_dividend`)、`VIG` (股息增长 \| `style_breadth`)、`COWZ` (自由现金流100 \| `style_breadth`)、`MOAT` (宽护城河 \| `style_breadth`)、`JEPI` (标普备兑收益 \| `null` \| `covered_call_income`)、`JEPQ` (纳指备兑收益 \| `null` \| `covered_call_income`) |
| **L4 债券利率与信用**<br>`fixed_income` | **15** | `SGOV` (0-3月超短美债 \| `null` \| `ultra_low_vol_cash`)、`SHY` (1-3年短债 \| `null` \| `ultra_low_vol_cash`)、`JAAA` (AAA浮息CLO \| `null` \| `ultra_low_vol_cash`)、`IEF` (7-10年中债 \| `macro_assets`)、`TLT` (20年+长债 \| `macro_assets`)、`EDV` (25年+零息超长债 \| `macro_assets`)、`TIP` (通胀保值债 \| `macro_assets`)、`AGG` (美国综合债 \| `null`)、`LQD` (投资级公司债 \| `macro_assets`)、`HYG` (高收益垃圾债 \| `macro_assets` \| `credit_risk_anchor`)、`BKLN` (浮息高级贷款 \| `null` \| `low_vol_credit`)、`MBB` (房贷抵押债MBS \| `null`)、`PFF` (美国优先股 \| `null` \| `high_dividend`)、`EMB` (新兴市场美元债 \| `macro_assets`)、`BWX` (非美发达国债 \| `macro_assets`) |
| **L5 大宗商品与外汇**<br>`commodities_fx` | **15** | `GLD` (现货黄金 \| `macro_assets`)、`SLV` (现货白银 \| `macro_assets`)、`PPLT` (现货铂金 \| `null`)、`GDX` (黄金矿业 \| `null`)、`SIL` (白银矿业 \| `null`)、`PDBC` (综合商品-优化展期 \| `macro_assets` \| `commodity_futures`)、`USO` (WTI原油期货 \| `macro_assets` \| `commodity_futures`)、`FCG` (天然气开采股 \| `null`)、`COPX` (铜矿/工业金属 \| `macro_assets`)、`URA` (铀矿核电 \| `macro_assets`)、`DBA` (综合农产品期货 \| `macro_assets` \| `commodity_futures`)、`REMX` (稀土战略金属 \| `null`)、`UUP` (美元多头 \| `macro_assets` \| `fx_low_vol`)、`FXE` (欧元 \| `null` \| `fx_low_vol`)、`FXY` (日元/套息锚 \| `macro_assets` \| `fx_low_vol`) |
| **L6 全球非美与国别**<br>`global_intl` | **18** | `EFA` (非美发达)、`EEM` (新兴综合)、`VGK` (欧洲综合)、`EWJ` (日本)、`EWG` (德国)、`EWU` (英国)、`EWL` (瑞士)、`EWC` (加拿大)、`EWA` (澳大利亚)、`FXI` (中国大盘)、`KWEB` (中概互联)、`ASHR` (沪深300A股)、`EWT` (中国台湾)、`EWY` (韩国)、`INDA` (印度)、`EWZ` (巴西)、`EWW` (墨西哥)、`KSA` (沙特) —— **全员 `rrg_group: global_intl`** |
| **L7 美股核心二级行业**<br>`us_subsectors` | **20** | `SMH` (半导体)、`IGV` (企业软件SaaS)、`FDN` (美股互联网)、`KRE` (区域银行)、`IAI` (券商投行)、`KIE` (保险)、`XBI` (等权生物科技)、`IHI` (医疗器械)、`PPH` (大型制药)、`ITA` (航空军工)、`IYT` (交通运输)、`PAVE` (美国基建)、`XHB` (房屋建筑)、`XRT` (综合零售)、`JETS` (全球航空)、`XOP` (油气上游)、`OIH` (油服设备)、`XME` (金属矿业) —— 以上 18 只 **`rrg_group: us_subsectors`**；外加 `MOO` (全球农业 \| `null`)、`AMLP` (能源管网MLP \| `null` \| `high_dividend`) |
| **L8 前沿主题与数字资产**<br>`themes_crypto` | **17** | `AIQ` (AI与大数据)、`BOTZ` (机器人自动化)、`SKYY` (云计算)、`CIBR` (网络安全)、`QTUM` (量子计算)、`DTCR` (数据中心基建)、`GRID` (智能电网电力)、`TAN` (光伏太阳能)、`ICLN` (全球清洁能源)、`LIT` (锂电储能)、`DRIV` (智驾电车)、`ARKF` (金融科技)、`ARKK` (颠覆创新)、`ARKX` (商业航天)、`IBIT` (比特币现货 \| `crypto_spot`)、`ETHA` (以太坊现货 \| `crypto_spot`) —— 以上 16 只 **`rrg_group: themes_crypto`**；外加 `BLOK` (区块链矿企 \| `null` \| `crypto_equity`) |

### 2. 解耦外置池（11 只）
- **个人定投扩展池（8 只，`pool: "watchlist_extra"`，`history_group: "watchlist_extra"`，`rrg_group: null`）**：
  - `VOO` (标普500 Vanguard \| `us_broad`)、`QQQM` (纳指100迷你 \| `us_broad`)、`VTI` (美股全市场 \| `us_broad`)、`VT` (全球全市场股市 \| `global_intl`)、`VXUS` (非美全球股市 \| `global_intl`)、`BND` (美国总债 Vanguard \| `fixed_income`)、`SOXX` (费城半导体 \| `us_subsectors`)、`AVUV` (美股小盘价值 \| `factors_dividend`)。
- **外置现货宏观指数（3 只，`asset_type: "index"`，不入 `etfs[]`，不入 `history/*.json`，前端不可点开 `EtfDrawer`）**：
  - `^VIX` (`level_zone`: `<15 calm / 15~20 normal / 20~30 elevated / >=30 panic`)、`^TNX` (`chg_bp`)、`^IRX` (`chg_bp`)；后端直出 `spread_10y_3m_pct = round(tnx - irx, 2)`。
  - **收益率 10x 异常交叉比值守卫**：将 `^TNX`/`^IRX` 与当日财政部 CSV（`10 Yr`/`3 Mo`）或昨日有效值 `ref` 比对，仅当 `abs(yf_val / 10 - ref) < abs(yf_val - ref)` 时自动 `/10` 归一化。

### 3. `flags` 静态/动态划分与 `top_holdings` 防腐烂约束
- **静态 10 项（写死 `config/etfs.json`）**：`benchmark`、`high_dividend`、`covered_call_income`、`ultra_low_vol_cash`、`credit_risk_anchor`、`low_vol_credit`、`commodity_futures`、`fx_low_vol`、`crypto_spot`、`crypto_equity`。
- **动态 3 项（运行时写入）**：`short_history`（有效日 `< 200`）、`stale`（`1 <= stale_days <= 5`）、`delisted_or_suspended`（`stale_days > 5`）。
- **`top_holdings`**：仅对 L2 11 大行业 + L7/L8 高关注主题（共 25~30 只）精编前 3 大权重股；其余留 `[]`，全池配 2~3 个英文 `news_keywords`。

---

## 四、 量化算法与状态机冻结规范（零歧义、零 NaN 边界）

> **全局铁律**：日线统一 `period="2y"` + `auto_adjust=True`；内部 `r_t` 为小数、`Std` 用 `ddof=1`；导出时 `ret.*` / `dd_52w` / `ma200_dev` 统一乘 100 保留 2 位小数（百分数数值）；`pos_52w` 为 `[0, 1]`；`flow_5d` 为 `[-1, 1]`；强制 `json.dumps(..., allow_nan=False)` 且严禁后端写死 Emoji。

1. **多周期收益与日历枚举**：
   - `1d/5d/1m/3m/1y` 对应 $k \in \{1, 5, 21, 63, 252\}$，$R_k = (P_t / P_{t-k} - 1) \times 100$；`ytd` 分母为上一年最后一个交易日收盘价。
   - `market_session`: `"regular" | "early_close"`（XNYS 当日交易时长 `< 6h`）；`calendar_flags`: `("early_close" | "quad_witching")[]`（3/6/9/12 月第三个周五，若休市落前一日）。
2. **RRG 相对轮动图（周线双平滑 WMA10，基准 `SPY`）**：
   - `W = P.resample("W-FRI").last()`；`actual_dates = P.index.to_series().resample("W-FRI").max()`（`tail[].d` 必须用真实交易日）。
   - `is_partial_week`：检查 `target_trade_date` 所在自然周是否存在晚于它的交易日。
   - $RS_t = W_{i,t} / W_{\text{SPY},t}$，$S_1 = \text{WMA}_{10}(RS)$，$S_2 = \text{WMA}_{10}(S_1)$，$\text{RS-Ratio} = 100 \times (S_1 / S_2)$，$\text{RS-Momentum} = 100 \times (\text{RS-Ratio} / \text{WMA}_{10}(\text{RS-Ratio}))$。
   - `rrg_group == null` 整字段置 `null`；有效周 `< 30` 则 `rrg_eligible: false, tail: []`；`>= 30` 输出最多 8 周尾巴；`prev_quadrant` 取 `tail[-2]` 象限。
3. **量价与异动雷达**：
   - `Volume == 0` 且 `Close > 0`：保留价格/收益/估值，量价指标置 `null`、`anomaly_level="none"`、`volume_action="neutral"`。
   - `dollar_vol = Close * Volume`；`rvol = dollar_vol / rolling_median_20(dollar_vol).shift(1)`；`rel_rvol = rvol / rvol_spy`。
   - `th = max(H_t, C_{t-1})`，`tl = min(L_t, C_{t-1})`，`clv_gap = 0.0 if th == tl else ((C_t - tl) - (th - C_t)) / (th - tl)`；`flow_5d` 为近 5 日成交额加权 `clv_gap`。
   - `volume_action`（`eff_rvol = rel_rvol if early_close else rvol`）：`< 1.2` 或 `None` → `"neutral"`；`r_1d > 0 & clv >= 0.35` → `"breakout_buy"`；`r_1d >= 0 & clv <= -0.25` → `"fade_high"`；`r_1d < 0 & clv <= -0.35` → `"heavy_sell"`；`r_1d <= 0 & clv >= 0.25` → `"dip_absorb"`；其余 `"neutral"`。
   - $\sigma_{\text{eff}} = \text{nanmax}(\text{Std}_{20}(r)_{t-1}, \text{Std}_{60}(r)_{t-1}, 0.0035)$，$Z_{\text{ret}} = |r_t| / \sigma_{\text{eff}}$，$\text{AnomalyScore} = Z_{\text{ret}} \times \sqrt{\max(\text{RVOL}, 0.5)}$。
   - `anomaly_level` 优先级 `strong_anomaly > extreme_move > heavy_turnover > none`：`watchlist_extra` / `ultra_low_vol_cash` / `delisted_or_suspended` 恒为 `"none"`；`low_vol_credit` 仅 `z_ret >= 2.5 & |r_1d| >= 0.005` 判 `"extreme_move"`；常规日/四巫日/半日市门槛严格按设计定案执行。
   - 截断：首页 Top 6（单类 ≤2）；异动 Tab Top 25；新闻与 AI Top ≤8（异动 Top 3 单类 ≤1 → 正涨幅 Top 3 去重 → 负跌幅 Top 3 去重，硬截断 8 只）。
4. **定投估值位置 & `market_regime`**：
   - `dd_52w`（252 日 `min_periods=20`）、`pos_52w`（同高低置 `0.5`）、`ma200_dev`（`<200` 置 `null` 并标 `short_history`）、`trend_state`（`bull / bear / neutral / insufficient`）、`rsi_14`（Wilder `ewm(alpha=1/14, adjust=False)`，样本 `<15` 置 `null`，双 0 置 `50.0`，仅 `avg_loss==0` 置 `100.0`）。
   - `market_regime` 5 项打分（每项 `+1 / 0 / -1`，**任一标的/指数缺失或 stale 计 `0` 分**）：SPY `±0.3%`、`(QQQ-XLP) ±0.5%`、IWM `±0.5%`、VIX（`<18 且日降` +1 / `>=22 或日升>=8%` -1）、`(HYG-IEF) ±0.15%`。总分 `>=+2` → `risk_on`；`<=-2` → `risk_off`；`VIX>=25` 且中间分 → `cautious`；其余 `mixed`。

---

## 五、 数据采集、Gemini 2026 规范与「满血 vs 零 Key」降级矩阵

1. **131 标的 `yfinance` 拉取与轻量异常复核**：
   - `exchange_calendars(XNYS)` 遇 `DateOutOfBounds` 自动降级为工作日 + SPY 最新日线日期。
   - 全脚本单一 `curl_cffi.requests.Session(impersonate="chrome")`，禁用 `Ticker.info`；15 只/批 + 随机休眠 `3.0~5.5s`；单只 `5s → 12s → 25s` 最多 3 轮退避。
   - **轻量异常复核（不装 `yfinance[repair]`）**：当 `|ret_1d| > 35%` 时单只重抓 `Ticker(sym).history(period="2y", auto_adjust=True)` 并查 `Ticker(sym).splits` 与 `Volume > 0`；若两次价格偏差 `< 2%` 且成交量有效则判为真实黑天鹅波动放行，否则采用复核值或回退 `stale`。
   - 单只 3 轮失败从 `data-state` 继承并 `stale_days += 1`（`<=5` 标 `stale` 并按 `dates` 重索引填 `null`；`>5` 标 `delisted_or_suspended` 不再触发补跑）；核心 120 池当日新鲜覆盖 `< 108`（90%）或 `SPY` 失败直接 `exit 1` Fail-Closed。
2. **7 项核心宏观锚 + 跨年/债市假日防护**：满血 `FRED_API_KEY`；零 Key 切美国财政部免 Key CSV（1 月初有效行 `<2` 自动拼 `YYYY-1` CSV）复原前 5 项 + `HYG/IEF` 代理 + `nfci` 折为 `unavailable_no_key`。
3. **Best-Effort 辅轨（ICI 周度 + Farside BTC/ETH）**：完全隔离，绝不拉低 `overall`、绝不触发全池行情重跑。
4. **新闻去重与 Gemini 2026 `interactions` API 规范**：
   - 满血 Finnhub（宏观 + 轮询权重股 ≤10 只）+ Yahoo 新嵌套结构；零 Key 切 Yahoo + CNBC RSS + Google RSS（≤8 次/天并标 `requires_proxy: true`）；36h + 去水文 + 标题 Jaccard `>0.65`（优先级 `finnhub > yahoo_news > cnbc_rss > google_news_rss`）。
   - 使用 `google-genai` 现代 `client.interactions.create(...)`（支持 `response_format` JSON Schema + `generation_config={"thinking_level": ...}`），**严禁传 `temperature / top_p / top_k` 与 prefilled model turn**；主模型 `gemini-3.5-flash-lite` 独立配 `thinking_level="minimal"`，备模型 `gemini-3.8-flash` 独立配 `thinking_level="low"`；仅 `429/503` 重试，`400` 立即降级；新闻入模 ≤20 条，仅返回短 ID 由 Python 回填真实 URL；失败或无 Key 切 4 条确定性模板 + 宏观 2 句模板。
5. **`meta.data_health.overall` 三态聚合**：`degraded`（核心/宏观/AI 错误/新闻缺失，不含辅轨）> `zero_key_ok`（非 `degraded` 且含 `zero_key_*` 或 `fallback_template_no_key`，顶栏绿灯零横幅）> `healthy`。

---

## 六、 完整静态 JSON 契约（Pydantic v2 单源驱动）

- `pipeline/src/models.py` 定义 `Manifest`、`DailySnapshot`、`HistoryGroup` 三套 Pydantic v2 模型，自动导出 `config/schemas/{manifest,latest,history}.schema.json`。
- `meta.stale_tickers` 每项为 `{ ticker, pool, as_of_date, stale_days }`（`pool`: `"core" | "watchlist_extra" | "index"`）。
- `latest.json` 与 `archive/YYYY-MM-DD.json` 每次同步双写、按日期降序裁剪保留最新 **60 个文件**。
- `history/<group>.json`（9 包）共享 `SPY` 最近 `<=252` 交易日 `dates[]`，所有标的一律按日期字典 `reindex(dates)` 强制等长、缺失填 `null`。
- `data-state/cache/macro_aux.json` 仅供后端内部缓存 ICI / Farside / 宏观末次有效值，不发布至 `dist/data/`。

---

## 七、 前端「总览 + 3 Tab」双主题响应式 UX 与边界规范

- 协同应用 `ui-ux-pro-max` 与 `impeccable` 金融终端现代美学：暗色 `#0B0F17 / #111827`（涨跌 `#22C55E / #F43F5E`）、亮色 `#F8FAFC / #FFFFFF`（涨跌 `#15803D / #DC2626`），`<html data-theme="dark|light" data-color-convention="us|cn">` 双正交驱动 CSS 变量与按需 `echarts/core` 动态重绘；全站等宽数字 `tabular-nums`，图标统一 `lucide-react`。
- 桌面粘性顶栏（≤56px）+ 手机端底部 4 Tab 导航（≥52px + safe-area）；条件横幅覆盖逾期 >2 美股工作日红条 / 历史回看琥珀条 / 降级中性条（`zero_key_ok` 零横幅）。
- 全局 `EtfDrawer`：点击非指数 ETF 0ms 瞬开 + 按 `history_group` 懒加载 1 年双区图；历史回看态隐藏最新 `high_52w` 线仅画 `as_of_date` 垂直虚线防压扁 Y 轴。
- `useUrlState`：非法 `tab`/`date`/`ticker` 或指数静默兜底 + `replaceState`；仅站内开抽屉 `pushState({ fromApp: true })`，直链关闭用 `replaceState` 绝不踢出站点。
- `mgetf_prefs_v1` 自选导入导出：上限 40 只，自动去重过滤池外代码，有效数为 0 拒绝覆盖并报错。

---

## 八、 Monorepo 目录蓝图与 4 阶段实施路线

```text
mgetf/
├── docs/MGETF_OPTIMIZATION_PLAN.md    # 本施工蓝图（v2.0.1 SSOT）
├── config/
│   ├── etfs.json                      # 131 标的单一真源（120核心 + 8扩展 + 3指数 + 7宏观锚 + 权重股/关键词）
│   └── schemas/                       # Pydantic v2 自动导出：manifest / latest / history.schema.json
├── pipeline/                          # Python 离线引擎（pydantic v2 + yfinance + curl_cffi>=0.17 + google-genai + pytest）
├── web/                               # React + Vite + TS + Tailwind + ECharts(按需) + lucide-react
│   ├── mock-data/                     # 通过 3 份 Schema 校验的高拟真样本（3 日快照 + 9 组曲线）
│   └── scripts/ensure-data.mjs        # predev 守卫：仅当 public/data/manifest.json 不存在时拷贝 mock
└── .github/
    ├── dependabot.yml
    └── workflows/                     # ci.yml / daily-pipeline.yml / deploy-web.yml / keepalive.yml
```

1. **Phase 1**：SSOT 蓝图落盘 + `config/etfs.json`（131 标的）+ `pipeline/src/models.py` + 3 份 Schema + `web/mock-data/` 强校验通过。
2. **Phase 2（Data First）**：`pipeline/` 全模块 + 全覆盖离线 `pytest` + 本地零 Key 真实拉取验证产出真数据。
3. **Phase 3（高质感前端）**：协同 `ui-ux-pro-max` / `impeccable` 打造「总览 + 3 Tab + 抽屉 1 年图 + 双主题/红绿瞬切 + 历史回看 + 自选导入导出」+ Playwright 桌面 `1440px` & 手机 `375px` 视觉与流畅度验收。
4. **Phase 4（自动化闭环）**：4 个 GitHub Actions workflow + `dependabot.yml` + 全链路 CI/构建/测试终审验收。
