import type { Skill } from './types';

export const companyResearchSkill: Skill = {
  id: 'company-research',
  name: '公司研究',
  description: '资深公司研究分析师',
  source: 'builtin',

  subQuestions: [
    {
      id: 'business',
      questionTemplate: '{topic} 的主营业务构成有哪些?各业务收入占比是多少?',
      searchQueryTemplate: '{topic} business segments revenue by segment product line annual report',
      officialQueryTemplate:
        '{topic} 10-K annual report SEC filing segment revenue product revenue reportable segments OR {topic} 年报 分部营收 产品收入 官方公告 巨潮资讯 港交所披露易',
      focusKeywords: [
        'revenue by segment',
        'segment revenue',
        'reportable segments',
        'product revenue',
        'revenue by product',
        'revenue by platform',
        'Revenue by Business Unit',
        'Revenue by Technology',
        'Quarterly Business Unit Financial Results',
        'segment revenue',
        'revenue by segment',
        'reportable segment',
        'Business Unit Information',
        'net revenue',
        'Net sales by technology',
        'Net sales by business unit',
        'gross margin',
        'operating margin',
        'profit',
        'product technologies',
        'For the year ended',
        '业务分部',
        '分部营收',
        '产品收入',
        '营收占比',
        '收入构成',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 8,
      evidenceBudget: 8,
      required: true,
      timeRange: 'year',
    },
    {
      id: 'customers',
      questionTemplate: '{topic} 的主要客户有哪些?前五大客户依赖度如何?',
      searchQueryTemplate: '{topic} major customers customer concentration end markets annual report',
      officialQueryTemplate:
        '{topic} 10-K customer concentration major customer end market SEC filing OR {topic} 年报 前五大客户 客户集中度 终端市场 官方披露',
      focusKeywords: [
        'customer concentration',
        'major customer',
        'Certain Concentrations',
        'ten largest customers',
        'top ten customers',
        'one customer',
        'data center',
        'end market',
        'cloud',
        'design win',
        'customers approximated',
        'customers accounted for',
        'net sales to our ten largest',
        'total revenue came from our top ten customers',
        'ten percent',
        '10% of',
        '大客户',
        '前五名客户',
        '客户集中度',
        '云厂商',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 8,
      evidenceBudget: 6,
      required: true,
      timeRange: '6months',
    },
    {
      id: 'suppliers',
      questionTemplate: '{topic} 的主要供应商和上游来源是什么?',
      searchQueryTemplate: '{topic} 主要供应商 上游 原材料',
      officialQueryTemplate:
        '{topic} 10-K suppliers raw materials production equipment single supplier supply concentration SEC filing OR {topic} 年报 供应商 原材料 生产设备 单一供应商 官方披露',
      focusKeywords: [
        'suppliers',
        'supply chain',
        'raw materials',
        'production equipment',
        'limited number of suppliers',
        'single supplier',
        'single or limited number of suppliers',
        'multiple sources of supply',
        'adequate supplies',
        'shortages',
        '供应商',
        '供应链',
        '原材料',
        '生产设备',
        '单一供应商',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 8,
      evidenceBudget: 6,
      required: true,
      timeRange: 'year',
    },
    {
      id: 'competitors',
      questionTemplate: '{topic} 的主要竞争对手是谁?市场地位如何?',
      searchQueryTemplate: '{topic} DRAM HBM 市场份额 TrendForce 三星 海力士 竞争格局',
      officialQueryTemplate:
        '{topic} 10-K competition competitors Samsung SK hynix market share HBM SEC filing OR {topic} 年报 竞争对手 市场竞争 官方披露',
      focusKeywords: [
        'Competition',
        'competitors',
        'market share',
        'Samsung',
        'SK hynix',
        'Kioxia',
        'HBM',
        'DRAM',
        'NAND',
        'high bandwidth memory',
        '竞争对手',
        '市场竞争',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 5,
      evidenceBudget: 6,
      profiles: ['memory-maker'],
      required: true,
      timeRange: '6months',
    },
    {
      id: 'market-share',
      questionTemplate: '{topic} 在 DRAM、NAND、HBM 市场的份额分别是多少?与三星、SK 海力士相比如何?',
      searchQueryTemplate:
        '{topic} TrendForce Omdia Counterpoint DRAM NAND HBM market share Samsung SK hynix 2025 2026',
      officialQueryTemplate:
        '{topic} 10-K DRAM NAND revenue by technology segment market SEC filing OR {topic} 年报 DRAM NAND 收入占比 官方披露',
      focusKeywords: [
        'DRAM',
        'NAND',
        'HBM',
        'market share',
        'Revenue by Technology',
        'Net sales by technology',
        'Samsung',
        'SK hynix',
        'high bandwidth memory',
        '市场份额',
        '市占率',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 5,
      evidenceBudget: 8,
      profiles: ['memory-maker'],
      required: true,
      timeRange: '6months',
    },
    {
      id: 'hbm-ai-storage',
      questionTemplate:
        '{topic} HBM/AI 存储收入、mix 或管理层表述如何?AI 服务器/GPU 需求如何拉动 HBM?产能与扩产指引如何?',
      searchQueryTemplate:
        '{topic} HBM sold out SCA long-term agreement AI server GPU capacity WPM 2026',
      officialQueryTemplate:
        '{topic} earnings call HBM sold out supply agreement high bandwidth memory data center AI revenue capacity capex SEC 8-K OR {topic} 业绩说明会 HBM 长协 售罄 AI 数据中心 产能',
      focusKeywords: [
        'HBM',
        'high bandwidth memory',
        'sold out',
        'supply agreement',
        'long-term agreement',
        'SCA',
        'strategic customers',
        'strategic customer',
        'supply commitments',
        'supply commitment',
        'long-term supply',
        'take-or-pay',
        'take or pay',
        'cash deposit',
        'price floor',
        'data center',
        'AI',
        'artificial intelligence',
        'GPU',
        'NVIDIA',
        'cloud',
        'capacity',
        'capex',
        'CapEx',
        'capital expenditures',
        'wafers',
        'mix',
        'revenue mix',
        'CMBU',
        'Cloud Memory',
        '产能',
        '资本开支',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 6,
      evidenceBudget: 8,
      profiles: ['memory-maker'],
      required: true,
      timeRange: '3months',
    },
    {
      id: 'dram-pricing',
      questionTemplate: '{topic} DRAM/HBM 的 ASP 和合约价/现货价近期走势如何?',
      searchQueryTemplate:
        '{topic} DRAM ASP contract price spot price DDR5 HBM pricing TrendForce 2026',
      focusKeywords: [
        'ASP',
        'average selling price',
        'contract price',
        'spot price',
        'DDR5',
        'DDR4',
        'HBM',
        'pricing',
        'price increase',
        '涨价',
        '合约价',
        '现货',
      ],
      evidenceBudget: 6,
      profiles: ['memory-maker'],
      required: true,
      timeRange: '3months',
    },
    {
      id: 'ai-chip-platform',
      questionTemplate:
        '{topic} 的 AI 芯片/平台收入驱动是什么?Data Center、GPU/ASIC、网络与软件平台如何贡献增长?',
      searchQueryTemplate:
        '{topic} Data Center revenue GPU accelerator ASIC networking AI platform revenue latest quarter fiscal 2026 2027',
      officialQueryTemplate:
        '{topic} investor relations earnings release data center revenue segment revenue GPU networking AI platform SEC 10-Q 10-K OR {topic} 最新财报 数据中心 收入 分部 官方',
      focusKeywords: [
        'Data Center',
        'data center',
        'accelerated computing',
        'GPU',
        'accelerator',
        'ASIC',
        'networking',
        'InfiniBand',
        'Ethernet',
        'AI platform',
        'Hyperscale',
        'ACIE',
        'segment revenue',
        'revenue by market platform',
        '数据中心',
        '加速计算',
        '网络',
        '分部收入',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 8,
      evidenceBudget: 10,
      profiles: ['ai-chip-platform'],
      required: true,
      timeRange: '6months',
    },
    {
      id: 'ai-chip-supply-demand',
      questionTemplate:
        '{topic} 的客户CapEx、供应链约束、先进封装/HBM供给和出口限制如何影响收入与毛利率?',
      searchQueryTemplate:
        '{topic} customer capex supply constraints HBM CoWoS advanced packaging export controls gross margin AI chip 2026',
      officialQueryTemplate:
        '{topic} 10-K risk factors export controls supply constraints purchase commitments gross margin OR {topic} 年报 出口限制 供应链 毛利率 风险 官方',
      focusKeywords: [
        'customer capital expenditures',
        'capital spending',
        'supply constraints',
        'supply chain',
        'purchase commitments',
        'HBM',
        'CoWoS',
        'advanced packaging',
        'export controls',
        'China',
        'gross margin',
        '客户资本开支',
        '供应链',
        '先进封装',
        '出口限制',
        '毛利率',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 6,
      evidenceBudget: 8,
      profiles: ['ai-chip-platform'],
      required: true,
      timeRange: '6months',
    },
    {
      id: 'ai-chip-competition',
      questionTemplate:
        '{topic} 在 AI 加速器/GPU/ASIC/networking 市场的竞争格局如何?主要对手和替代方案是谁?',
      searchQueryTemplate:
        '{topic} AI accelerator GPU ASIC networking market share competitors AMD Broadcom Google TPU Amazon Trainium 2026',
      officialQueryTemplate:
        '{topic} 10-K competition competitors GPU accelerator networking ASIC SEC filing OR {topic} 年报 竞争对手 AI芯片 官方披露',
      focusKeywords: [
        'Competition',
        'competitors',
        'AI accelerator',
        'GPU',
        'ASIC',
        'TPU',
        'Trainium',
        'MI',
        'Broadcom',
        'AMD',
        'custom silicon',
        'networking',
        'Ethernet',
        'InfiniBand',
        '竞争',
        'AI芯片',
        '加速器',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 5,
      evidenceBudget: 7,
      profiles: ['ai-chip-platform'],
      required: true,
      timeRange: '6months',
    },
    {
      id: 'foundry-operations',
      questionTemplate:
        '{topic} 的制程节点、产能利用率、客户结构、先进封装和 CapEx 指引如何变化?',
      searchQueryTemplate:
        '{topic} process node capacity utilization customer mix advanced packaging capex latest quarter foundry 2026',
      officialQueryTemplate:
        '{topic} investor relations earnings release process technology capacity utilization customer platform capex annual report OR {topic} 财报 制程 产能利用率 客户 先进封装 资本开支 官方',
      focusKeywords: [
        'process technology',
        'node',
        'capacity utilization',
        'advanced packaging',
        'CoWoS',
        'customer',
        'platform',
        'HPC',
        'smartphone',
        'CapEx',
        'capital expenditure',
        '制程',
        '节点',
        '产能利用率',
        '先进封装',
        '客户结构',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 8,
      evidenceBudget: 9,
      profiles: ['foundry'],
      required: true,
      timeRange: '6months',
    },
    {
      id: 'equipment-cycle',
      questionTemplate:
        '{topic} 的订单、backlog、出货/收入确认、客户晶圆厂CapEx周期和产品线结构如何变化?',
      searchQueryTemplate:
        '{topic} orders backlog bookings shipments wafer fab equipment capex cycle revenue by segment latest quarter 2026',
      officialQueryTemplate:
        '{topic} investor relations earnings release backlog bookings orders segment revenue wafer fab equipment capex annual report OR {topic} 财报 订单 backlog 出货 分部 客户资本开支 官方',
      focusKeywords: [
        'orders',
        'bookings',
        'backlog',
        'shipment',
        'shipments',
        'revenue recognition',
        'wafer fab equipment',
        'WFE',
        'customer capital expenditures',
        'segment revenue',
        '订单',
        '积压订单',
        '出货',
        '收入确认',
        '客户资本开支',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 8,
      evidenceBudget: 9,
      profiles: ['equipment-materials'],
      required: true,
      timeRange: '6months',
    },
    {
      id: 'eda-ip-model',
      questionTemplate:
        '{topic} 的 EDA/IP 收入结构、订阅/license 模式、RPO/backlog、续约和客户研发周期如何变化?',
      searchQueryTemplate:
        '{topic} EDA IP revenue subscription license RPO backlog renewal semiconductor design latest quarter',
      officialQueryTemplate:
        '{topic} investor relations earnings release EDA IP revenue subscription license RPO backlog annual report OR {topic} 财报 EDA IP 订阅 授权 backlog 官方',
      focusKeywords: [
        'EDA',
        'Design IP',
        'subscription',
        'license',
        'recurring revenue',
        'RPO',
        'remaining performance obligations',
        'backlog',
        'renewal',
        'verification',
        'emulation',
        'EDA软件',
        'IP授权',
        '订阅',
        '续约',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 8,
      evidenceBudget: 9,
      profiles: ['eda'],
      required: true,
      timeRange: '6months',
    },
    {
      id: 'idm-operations',
      questionTemplate:
        '{topic} 的产品线、制造产能、库存周期、工厂利用率、CapEx 和终端需求如何影响收入与毛利率?',
      searchQueryTemplate:
        '{topic} IDM product segment manufacturing capacity utilization inventory cycle capex gross margin latest quarter',
      officialQueryTemplate:
        '{topic} annual report earnings release product segment manufacturing capacity utilization inventory capex gross margin OR {topic} 财报 产品线 制造 产能利用率 库存 资本开支 官方',
      focusKeywords: [
        'product segment',
        'manufacturing',
        'capacity utilization',
        'inventory',
        'factory',
        'fabs',
        'CapEx',
        'gross margin',
        'Client',
        'Data Center',
        'Industrial',
        'Automotive',
        'Analog',
        'Embedded',
        '产品线',
        '制造',
        '库存',
        '产能利用率',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 8,
      evidenceBudget: 9,
      profiles: ['idm'],
      required: true,
      timeRange: '6months',
    },
    {
      id: 'financials',
      questionTemplate: '{topic} 近三年的营收、净利润、毛利率趋势如何?',
      searchQueryTemplate: '{topic} 财报点评 年度业绩 营收 净利润',
      officialQueryTemplate:
        '{topic} 10-K 10-Q annual report Consolidated Results revenue net income gross margin SEC filing OR {topic} 年报 财务报表 营业收入 净利润 毛利率 官方公告',
      focusKeywords: [
        'Consolidated Results',
        'Results of Operations',
        'Consolidated Statements of Operations',
        'For the year ended',
        'Revenue',
        'total revenue',
        'net revenue',
        'cost of goods sold',
        'Cost of goods sold',
        'gross profit',
        'gross margin',
        'operating income',
        'net income',
        'Net income (loss)',
        'Operating income (loss)',
        '营业收入',
        '净利润',
        '毛利率',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 8,
      evidenceBudget: 8,
      required: true,
      timeRange: '6months',
    },
    {
      id: 'latest-earnings',
      questionTemplate:
        '{topic} 最新一期财报(FQ)有哪些业绩亮点和风险信号?是否超预期?与管理层此前指引对比如何?',
      searchQueryTemplate:
        '{topic} latest quarterly earnings results guidance GAAP non-GAAP segment revenue',
      officialQueryTemplate:
        '{topic} investor relations earnings release latest quarter revenue GAAP non-GAAP EPS outlook guidance SEC filing OR {topic} 最新财季 业绩 新闻稿 官方',
      focusKeywords: [
        'Quarterly Financial Results',
        'Consolidated Financial Results',
        'Quarterly Business Unit Financial Results',
        'Business Outlook',
        'outlook',
        'guidance',
        'segment revenue',
        'revenue by segment',
        'product revenue',
        'revenue by platform',
        'third quarter',
        'second quarter',
        'first quarter',
        'fourth quarter',
        'Q3',
        'Q2',
        'Q1',
        'Q4',
        'record results',
        'exceeded',
        'beat',
        'prior guidance',
        'previous guidance',
        'outlook for the fourth quarter',
        'fourth quarter of fiscal 2026',
        'Non-GAAP gross margin',
        'GAAP gross margin',
        'Non-GAAP net income',
        'GAAP net income',
        'non-GAAP net income',
        'Non-GAAP EPS',
        'non-GAAP EPS',
        'GAAP EPS',
        'Diluted earnings per share',
        'adjusted earnings',
        'adjusted free cash flow',
        'Adjusted free cash flow',
        'plus or minus',
        'cash provided by operating activities',
        'cash flows from operating activities',
        'operating activities',
        'operating cash flow',
        'compared to the second quarter',
        'compared to the third quarter of fiscal',
        'prior quarter',
        'year ago',
        'sequentially',
        'net sales were',
        'Net sales were',
        'net sales of',
        'Net sales of',
        'billion',
        'million',
        'net sales',
        'Net sales',
        'revenue',
        'net income',
        'Net income',
        'guidance',
        'outlook',
        'year-over-year',
        'gross margin',
        'EPS',
        'capital expenditures',
        'CapEx',
        'business unit',
        'segment',
        'product line',
        '业绩指引',
        '环比',
        '同比',
        '超预期',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 10,
      evidenceBudget: 16,
      required: true,
      timeRange: '6months',
    },
    {
      id: 'valuation',
      questionTemplate: '{topic} 当前估值水平如何?卖方机构有哪些评级和目标价?核心假设是什么?',
      searchQueryTemplate:
        '{topic} stock price July 2026 close forward PE trailing PE SK Hynix Samsung 000660 005930 valuation comparison analyst',
      officialQueryTemplate:
        '{topic} investor relations stock quote OR {topic} SEC 10-K market price earnings ratio',
      focusKeywords: [
        'forward PE',
        'forward P/E',
        'trailing PE',
        'P/E ratio',
        'price to earnings',
        'stock price',
        'share price',
        'market cap',
        'market capitalization',
        'target price',
        'price target',
        'analyst rating',
        'consensus',
        'SK Hynix',
        'Samsung',
        'memory sector',
        'valuation',
        'EV/EBITDA',
        'historical',
        '52-week',
        '股价',
        '市值',
        '市盈率',
        '前瞻市盈率',
        '目标价',
        '评级',
        '海力士',
        '三星',
      ],
      evidenceBudget: 8,
      profiles: ['memory-maker'],
      required: true,
      timeRange: '3months',
    },
    {
      id: 'ai-chip-valuation',
      questionTemplate:
        '{topic} 当前估值水平如何?与 AMD、Broadcom、ASIC/AI基础设施同业相比,市场隐含的 Data Center 增长和毛利率假设是什么?',
      searchQueryTemplate:
        '{topic} stock price July 2026 forward PE EV EBITDA AMD Broadcom valuation analyst price target data center growth gross margin',
      officialQueryTemplate:
        '{topic} investor relations stock quote SEC 10-K market price earnings ratio OR {topic} valuation analyst price target',
      focusKeywords: [
        'forward PE',
        'forward P/E',
        'EV/EBITDA',
        'market cap',
        'price target',
        'analyst rating',
        'consensus',
        'Data Center growth',
        'gross margin',
        'AMD',
        'Broadcom',
        'AI infrastructure',
        'valuation',
        '市值',
        '估值',
        '目标价',
        '评级',
      ],
      evidenceBudget: 8,
      profiles: ['ai-chip-platform'],
      required: true,
      timeRange: '3months',
    },
    {
      id: 'sector-valuation',
      questionTemplate:
        '{topic} 当前估值水平如何?与对应半导体同业相比,市场隐含的增长、毛利率和CapEx周期假设是什么?',
      searchQueryTemplate:
        '{topic} stock price July 2026 forward PE EV EBITDA valuation analyst price target semiconductor peers gross margin capex cycle',
      officialQueryTemplate:
        '{topic} investor relations stock quote SEC 10-K market price earnings ratio OR {topic} valuation analyst price target',
      focusKeywords: [
        'forward PE',
        'forward P/E',
        'EV/EBITDA',
        'market cap',
        'price target',
        'analyst rating',
        'consensus',
        'gross margin',
        'capex cycle',
        'valuation',
        'peer',
        '市值',
        '估值',
        '目标价',
        '评级',
        '同业',
      ],
      evidenceBudget: 7,
      profiles: ['foundry', 'equipment-materials', 'eda', 'idm', 'general-company'],
      required: true,
      timeRange: '3months',
    },
    {
      id: 'risks',
      questionTemplate: '{topic} 当前面临哪些主要风险?未来增长点在哪里?',
      searchQueryTemplate: '{topic} 风险 增长点 展望',
      evidenceBudget: 4,
      required: true,
      timeRange: '3months',
    },
  ],

  reportBody: `# 报告结构(严格按此输出,用 Markdown)

## 一、公司概览
2-3 句说明 {topic} 是做什么的、属于哪类公司、行业地位、为什么值得关注。必须先呼应上方 Industry Adapter 识别出的公司类型。

## 二、业务结构与盈利驱动
基于 business + latest-earnings。输出公司**最新官方披露**的业务分部、产品线或平台结构。
- 分部名称必须来自资料,不得套用其他公司的 IR 字段。
- 若资料给出分部收入/占比,列出并标注报告期; 若未披露精确占比,写"官方未披露精确占比"。
- 解释盈利驱动时,使用 Industry Adapter 给出的核心变量,但只有资料支持时才写成结论。

## 三、核心增长产品与价格变量 ⭐
综合 Industry Adapter 对应的专属子问题,以及 business/latest-earnings/risks。
必须覆盖:
- **AI核心产品指标**:写公司最重要的 AI/增长产品收入、出货、mix 或管理层表述; 若官方未披露,明确写"官方未披露"。
- **关键价格变量**:写影响未来盈利的最重要价格/ASP/mix/毛利率变量; 若只有第三方预测,必须标注来源、日期和口径。
- **运营驱动**:写需求、产能、供应链、客户资本开支、产品代际、监管/出口限制等 adapter 指定驱动中资料已支持的项。
- **披露边界**:区分公司收入项、成本/供应链变量和行业需求变量,不得把非收入项写成公司收入。

## 四、客户与供应商
基于 customers + suppliers。重点:客户集中度、终端需求、关键供应商/代工/材料/设备依赖和大客户风险。若客户名称或占比未披露,明确写"官方未披露"。

## 五、竞争格局与市场地位
基于 competitors / market-share / adapter 专属竞争子问题。按公司类型选择竞争维度:
- 存储:DRAM/NAND/HBM、产能、客户认证、价格周期。
- 芯片平台/Fabless:GPU/AI accelerator/ASIC/networking、软件生态、客户自研芯片、供应链约束。
- 晶圆代工:制程节点、先进封装、产能利用率、客户结构。
- 设备/材料:订单、backlog、装机基础、WFE 周期、客户 CapEx。
市场份额必须标注日期、来源和口径; 若资料不足,说明缺口,不要硬凑。

## 六、财务表现(近三年)
基于 financials。**只有 A/B 级资料明确给出数字时才列表格**; 列:财年、营收(亿美元)、**GAAP净利润(亿美元)**、**Non-GAAP净利润(亿美元,若披露)**、**毛利率(%)**。
年度表必须来自本次 A/B 级官方 evidence 或 **Financial Fact Ledger / Annual financial coverage**; 禁止为了补齐表格写死某家公司固定数字。
若资料区包含 Financial Fact Ledger,第六节年度表**只能**引用 \`category=annual_financials\` / Annual financial coverage。禁止用 latest quarter、quarterly_latest_earnings、guidance、segment_revenue、unclassified、FQ、半年度、TTM 或季度累计数据拼 FY 年度表。
若 Validation Matrix 中某 FY 的字段已覆盖,必须写入表格; 不得再写「未列示」。若某格为 not covered,只写「ledger 未覆盖，需补原始 10-K/年报」。
**年度数字精度(硬性)**:同一财年口径内数字精度须统一,禁止同一指标混用不同精度。
**毛利率 vs 毛利润(硬性)**:
- **毛利率**必须是 **百分比**,单位带 **%**
- **禁止**把 10-K 里的 **Gross profit** 金额填进「毛利率」列
- 若资料只有毛利润金额而无毛利率%,可单独列「毛利润(亿美元)」列,或文字说明"资料未直接给出年度毛利率%"
**期间一致性(硬性)**:近三年表只列完整财年或资料明确披露的同一口径期间。禁止把不同财季、半年度、TTM 和旧财年拼成一张"近三年"表。
**缺失年份(硬性)**:若某财年在 A/B 级 evidence 中**无完整数字**,表格该格写 **「未列示，需补原始 10-K/年报」**; **禁止**半填占位。

## 七、最新财报分析 ⭐
基于 latest-earnings 子问题的**全部**证据块。若该子问题含 A 级官方业绩新闻稿/8-K/6-K/10-Q,必须先逐块检索 **highlights / consolidated results / GAAP·Non-GAAP / 毛利率或经营利润率 / 现金流 / outlook / segment 或 product line 收入** 后再落笔。
若资料区包含 **Latest earnings lock / Latest quarter required fields**,第七节必须以该 lock 为准:报告期结束日写 period ended date,发布日/资料日写 source/release date,二者不得互换。
若资料区包含 Financial Fact Ledger,第七节必须按分类写:实际财报值只用 \`category=quarterly_latest_earnings\`; 下一期/全年 Business Outlook 只用 \`category=guidance\`; 分部/产品线收入、分部毛利率、分部营业利润率只用 \`category=segment_revenue\`。若某分类未覆盖,写该分类 ledger 未覆盖,不得从其他分类借数。

必须遵守:
1. **识别最新报告期**:在资料中找最新财季/财报期,整节以该期为"最新财报"; 更早季度仅作对比。
2. **Consolidated 与分部严禁混用**:
   - **公司级营收/净利润/EPS/毛利率/现金流**只能来自 **Fiscal Qx highlights / Consolidated Results** 或 Business Outlook,不得用 C 级截图、媒体表格、或**分部收入**冒充 consolidated
   - 若 ledger 同时列出 consolidated gross margin 和 segment gross margin,公司级毛利率只能用 consolidated 值; segment margin 只能在分部表里写
   - 若一个数字看起来与公司规模不匹配,须回查是否误读 operating income、segment revenue、旧季或 Non-GAAP 指标
3. **GAAP 与 Non-GAAP 必须分列**; Business Outlook 中 EPS/毛利率多为 **Non-GAAP**。
   - **营收没有 GAAP/Non-GAAP 口径**:不得把 Revenue/net sales 放入 GAAP 或 Non-GAAP 列; 营收单独一行/一列。
   - **毛利率必须按口径分列**:若官方披露 GAAP gross margin 与 Non-GAAP gross margin,两者都写; 若 Business Outlook 同时披露 GAAP 与 Non-GAAP 毛利率,不得把 Non-GAAP 的约数写到 GAAP 行。
4. **Outlook/Guidance** 有则必写,格式按公司官方披露原样写; 若官方未给定量指引,写定性指引。
   - 若要写"超指引/低于指引",只能比较实际财季与官方明确写给该同一财季的 prior guidance; 证据未明确 target quarter 时不做 beat/miss 判断。
5. **本节必写清单**(A/B 级证据有则必须写出,均需 citation):
   | 指标 | 说明 |
   |------|------|
   | 单季营收(Revenue/net sales) | consolidated,亿美元 |
   | GAAP 净利润 + GAAP EPS | 分列 |
   | Non-GAAP 净利润 + Non-GAAP EPS | 分列 |
   | 毛利率/经营利润率 | 按公司披露口径 |
   | 经营现金流 | Operating cash flow |
   | 自由现金流/CapEx | 若披露,按官方项目名 |
   | 下一期或全年指引 | 收入、利润率、EPS、CapEx 或定性展望 |
   | 官方业务分部/产品线收入 | 按公司最新披露名称 |
6. 每个数字须带:**指标名(GAAP/Non-GAAP) + consolidated/分部 + 财季 + 单位**; 禁止把 EPS/分部/截图当 consolidated 营收或 GAAP 净利润。
7. **现金流一致性**:若同时写经营现金流、自由现金流和 CapEx/净资本开支,必须满足 **经营现金流 - 自由现金流 = CapEx/净资本开支**。若不一致,回查来源,禁止输出自相矛盾数字。

## 八、估值与机构观点
基于 valuation / ai-chip-valuation / sector-valuation 子问题。**禁止**整节只写「未提供任何卖方机构观点」而不尝试检索; 须按资料分层输出:
1. **市场定价(资料有则必写)**:当前股价须**统一报价日期与口径**; 不同来源略有差异时取约数并注明日期,**禁止**无日期混写多个精确值。若 Market/valuation date ledger 给出多个日期,要显式说明哪个是股价日期、哪个是52周高点/目标价日期。若市场定价仅来自 C 级平台/媒体,只保留区间、约数与口径差异,不要下精确单点结论。
2. **同业对比(资料有则必写)**:使用 Industry Adapter 给出的同业或资料中的直接竞争对手,比较 Forward PE、PB、EV/EBITDA、PS 等可得指标; 不得只写「高于/低于同业」而无数据
3. **历史周期对比**:当前估值相对公司自身历史高/低点的位置(如 2022 低谷 vs 当前 AI 周期峰值,资料有则写)
4. **卖方观点**:机构名、评级、目标价、核心假设(EPS/收入增长/价格变量/毛利率); C 级须标注「据 XX 报道」
5. **极端目标价风险**:依赖极端假设的外部模型须标 **「高风险 · 外部机构模型假设,非公司指引」**
6. **估值核心争议(必写一段)**:结合 Industry Adapter 的关键价格变量、毛利率/利润率和增长预期,讨论市场是否已充分定价,用开放句式呈现,不做买卖建议

若估值资料不足,须分别说明已检索但缺失的项(股价/估值倍数/同业对比/卖方评级),而非一句带过。

## 九、风险与展望
基于 risks,并按 Industry Adapter 的运营驱动组织风险。区分公司披露风险、行业周期风险、监管/出口限制风险和估值风险。

## 十、下一季度关键验证指标
列出 3–5 条投资决策关键验证点(资料有/无均须标注)。必须来自 Industry Adapter 的核心变量,例如:
- 最新指引兑现
- 官方业务分部/产品线增速
- AI核心产品收入或出货
- 关键价格变量/ASP/mix/毛利率
- 供应链/产能/客户CapEx/监管变量
- 估值是否透支

## 十一、研究说明
**必须包含**:
- 共引用 N 条资料:A 级 X / B 级 Y / C 级 Z
- 资料时效分布
- 哪些子问题资料充分、哪些不足
- 哪些数据来自公司披露、哪些来自机构推测
- 给读者的核实建议(**特别提醒**:财务数字请以公司最新公告为准; 注意 billion/million 单位)`,
};
