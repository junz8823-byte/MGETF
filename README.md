# MGETF — 美股核心 ETF 监控看板

纯 **GitHub Pages + GitHub Actions** 全家桶驱动的美股跨资产 ETF 离线研究看板（零服务器、零月租、零运维），集 **跨资产宏观温度计**、**RRG 相对轮动 + 放量异动雷达**、**中长线定投估值池** 与 **60 交易日历史回看** 于一体。

## 核心覆盖（131 标的单一真源 `config/etfs.json`）

- **120 只核心 ETF（L1~L8，零同指数重复）**：美股宽基（10）、11 大一级行业（11）、风格因子与红利（14）、债券利率与信用（15）、大宗商品与外汇（15）、全球非美与国别（18）、美股核心二级行业（20）、前沿主题与数字资产（17）；其中 **98 只**覆盖 6 组 RRG 相对轮动图。
- **8 只个人定投扩展池（`watchlist_extra`）**：`VOO`、`QQQM`、`VTI`、`VT`、`VXUS`、`BND`、`SOXX`、`AVUV`（不进入核心热力/RRG/异动，专供自选与定投估值追踪）。
- **3 只外置现货宏观指数**：`^VIX`、`^TNX`、`^IRX`（直出 `10Y-3M` 利差），搭配 **7 项核心宏观锚**（`DGS10 / DGS2 / T10Y2Y / DFII10 / T10YIE / HY OAS / NFCI`）及 ICI 周度 / Farside 加密日流向辅轨。

## 零 Key 一键运行（开箱即用）

无需配置任何 API Secret 即可全链路绿灯运行并部署：

- **行情与指标**：131 标的均经 `yfinance` + `curl_cffi` 免 Key 拉取并本地计算全套多周期收益、RRG、异动分与定投估值指标。
- **宏观利率锚**：无 `FRED_API_KEY` 时自动切至 **美国财政部官方免 Key CSV** 精准复原 5 项名义/实际利率与盈亏平衡通胀，信用锚自动切至池内 `HYG/IEF` 代理（显式标注代理），`NFCI` 优雅折叠。
- **新闻与早报**：无 `FINNHUB_API_KEY` / `GEMINI_API_KEY` 时自动切至 Yahoo Finance + CNBC/Google 公开 RSS（含代理提示标记）与 Python 确定性规则模板早报，顶栏绿灯无报错横幅（`overall: "zero_key_ok"`）。

## 可选免费 Secrets（配置即自动升级满血版）

在仓库 **Settings → Secrets and variables → Actions → Secrets** 中按需添加（全免费层）：

| Secret 名称 | 作用 | 未配置时的零 Key 降级行为 |
| --- | --- | --- |
| `GEMINI_API_KEY` | 解锁每日 1 次结构化中文 AI 早报、宏观利率点评与异动归因翻译（基于 `google-genai` Interactions API） | 自动切换为确定性规则模板早报，新闻展示英文原标题与原文链接 |
| `FRED_API_KEY` | 解锁全部 7 项 FRED 官方宏观序列（含真实 `BAMLH0A0HYM2` HY OAS 信用利差与 `NFCI` 金融条件指数） | 美国财政部免 Key CSV 复原前 5 项 + `HYG/IEF` 信用代理 + `NFCI` 折叠 |
| `FINNHUB_API_KEY` | 解锁宏观快讯与 28 只核心行业/主题 ETF 前 3 大权重股精准新闻归因 | 切换至 Yahoo News + CNBC RSS + 限频 Google News RSS |

可选 **Repository Variables**（不配即用默认值）：
- `GEMINI_PRIMARY_MODEL`（默认 `gemini-3.5-flash-lite`）
- `GEMINI_FALLBACK_MODEL`（默认 `gemini-3.8-flash`）

## Fork 后首次上线指引（必读）

1. **开启 GitHub Pages（Actions 发布模式）**：
   进入 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
2. **手动启用一次 Actions 定时任务（重要）**：
   GitHub 默认会禁用 Fork 仓库中的所有定时 Workflow。请进入仓库的 **Actions** 页面点击 **I understand my workflows, go ahead and enable them**，并手动启用 `daily-pipeline.yml` 与 `keepalive.yml`（可同时点击 `daily-pipeline.yml` → **Run workflow** 触发首次数据抓取与冷启动发布）。
3. **每日排程**：
   周二至周六北京时间 **07:23 BJT** 主跑（UTC `23 23 * * 1-5`）+ **08:37 BJT** 智能补洞（UTC `37 0 * * 2-6`）；数据落盘于独立 `data-state` 分支（日常增量可 `git revert`，每月自动打 `backup-prev-month` 标签后归 1 保持 O(1) 体积）。

## 目录结构

```text
├── docs/MGETF_OPTIMIZATION_PLAN.md   # v2.0.1 架构与算法施工蓝图（SSOT）
├── config/
│   ├── etfs.json                     # 131 标的与 7 宏观锚单一真源
│   └── schemas/                      # Pydantic v2 自动导出的 3 份 JSON Schema
├── pipeline/                         # Python 3.12+ 离线量化与采集引擎 (uv)
├── web/                              # React + Vite + TS + Tailwind + ECharts 前端
│   └── mock-data/                    # 通过全部 Schema 校验的本地开发拟真样本
└── .github/workflows/                # ci / daily-pipeline / deploy-web / keepalive
```

## 本地快速验证

```powershell
# 1. 初始化 Python 引擎环境并导出 / 校验 Schema 与 mock 数据
cd pipeline
uv sync
uv run python -m src.export_schemas
uv run python -m src.generate_mock

# 2. 启动前端预览（自动按需加载 mock-data）
cd ../web
npm install
npm run dev
```

> 免责声明：本项目所有数据与分析均基于公开收盘信息自动生成，仅供个人研究与参考，不构成任何投资建议。
