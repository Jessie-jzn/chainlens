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
      searchQueryTemplate: '{topic} 业务分部 营收占比 年报',
      officialQueryTemplate:
        '{topic} 10-K annual report SEC filing Revenue by Business Unit Revenue by Technology DRAM NAND OR {topic} 年报 分部营收 产品收入 官方公告 巨潮资讯 港交所披露易',
      focusKeywords: [
        'Revenue by Business Unit',
        'Revenue by Technology',
        'Quarterly Business Unit Financial Results',
        'segment revenue',
        'revenue by segment',
        'reportable segment',
        'Business Unit Information',
        'Cloud Memory Business Unit',
        'Core Data Center Business Unit',
        'Mobile and Client Business Unit',
        'Automotive and Embedded Business Unit',
        'CMBU',
        'CDBU',
        'MCBU',
        'AEBU',
        'net revenue',
        'Net sales by technology',
        'Net sales by business unit',
        'DRAM revenue',
        'DRAM products',
        'NAND revenue',
        'NAND products',
        'gross margin',
        'operating margin',
        'profit',
        'Other products',
        'Trade NAND',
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
      searchQueryTemplate: '{topic} 主要客户 大客户 HBM NVIDIA 云厂商 客户集中度',
      officialQueryTemplate:
        '{topic} 10-K customer concentration major customer data center end market HBM SEC filing OR {topic} 年报 前五大客户 客户集中度 数据中心 官方披露',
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
        'NVIDIA',
        'graphics',
        'HBM',
        'high bandwidth memory',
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
      required: true,
      timeRange: '6months',
    },
    {
      id: 'market-share',
      questionTemplate: '{topic} 在 DRAM、NAND、HBM 市场的份额分别是多少?与三星、SK 海力士相比如何?',
      searchQueryTemplate:
        '{topic} TrendForce Omdia DRAM NAND HBM market share 三星 SK海力士 市占率 2026',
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
      required: true,
      timeRange: '6months',
    },
    {
      id: 'hbm-ai-storage',
      questionTemplate:
        '{topic} HBM 收入占比多少?AI 服务器/GPU 需求如何拉动 HBM?产能与扩产指引如何?',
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
      required: true,
      timeRange: '3months',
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
        '{topic} FQ3 FY2026 third quarter fiscal 2026 June earnings results beat guidance',
      officialQueryTemplate:
        '{topic} investor relations earnings release latest quarter net sales GAAP non-GAAP EPS Business Outlook SEC 8-K filing OR {topic} 2026财年 最新财季 业绩 新闻稿 官方',
      focusKeywords: [
        'Third Quarter Fiscal 2026',
        'third quarter of fiscal 2026',
        'FQ3-26',
        'Quarterly Financial Results',
        'Consolidated Financial Results',
        'Quarterly Business Unit Financial Results',
        'Business Outlook',
        'third quarter',
        'Q3',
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
        'Automotive and Embedded Business Unit',
        'Cloud Memory Business Unit',
        'Core Data Center Business Unit',
        'Mobile and Client Business Unit',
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
        'FQ4-26',
        'year-over-year',
        'gross margin',
        'EPS',
        'capital expenditures',
        'CapEx',
        'business unit',
        'CMBU',
        'CDBU',
        'MCBU',
        'AEBU',
        'HBM',
        'strategic customers',
        'supply commitments',
        'take-or-pay',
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
      searchQueryTemplate: '{topic} 估值 PE PB 机构评级 目标价 EPS 假设 HBM 研报',
      evidenceBudget: 5,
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
2-3 句说明 {topic} 是做什么的、行业地位、为什么值得关注。

## 二、业务结构与盈利驱动
基于子问题 business 的资料。**必须点明**:DRAM vs NAND 的收入/利润贡献差异(HBM 属于 DRAM 高端子类); 若资料有 DRAM/NAND 占比数字则列出并标注财季; 若无精确占比,说明资料缺口但不要回避"DRAM 通常是核心利润来源"这一结构(需有 A/B 级资料支撑时才写结论)。
若官方披露四大业务分部,**必须完整列出四分部,禁止用「等」省略**:
- **CMBU** Cloud Memory Business Unit
- **CDBU** Core Data Center Business Unit
- **MCBU** Mobile and Client Business Unit
- **AEBU** Automotive and Embedded Business Unit
若 latest-earnings / business 资料有**单季分部 net sales**,须列出四分部金额并标注财季(例:FQ3-26 CMBU/CDBU/MCBU/AEBU 各多少亿美元)。

## 三、AI 存储与定价(投资核心变量) ⭐
综合 hbm-ai-storage + dram-pricing 子问题。**逐项覆盖,资料有则写、无则写"资料中未提及"**:
- HBM 收入占比或管理层对 HBM 混合比的表述
- **HBM 产能售罄、战略客户长期协议(SCA)、价格底线/ASP 支撑、毛利率抬升**(资料有则优先写; 这是当前 AI 存储投资逻辑的核心)
- 若 A/B 级官方披露有 SCA 细节,**必须写出具体条款**:战略客户数量、承诺总额(亿美元)、是否含 take-or-pay/现金定金/价格底线(例:16 个战略客户、约 220 亿美元多年供应承诺)
- HBM/DRAM 产能与 CapEx 指引
- AI 服务器/GPU 需求与主要客户生态(NVIDIA/CSP 等; 未披露名称须标注)
- DRAM/HBM ASP 或合约价/现货价走势

## 四、客户与供应商
基于 customers + suppliers。重点:客户集中度、HBM/数据中心客户结构、大客户依赖风险。

## 五、竞争格局与市场份额
基于 competitors + market-share。**必须尝试输出**:
- DRAM 市场份额(三星/SK海力士/目标公司),标注资料日期; 若仅有 C 级也需列出并标注"据 XX"
- **HBM 份额须谨慎**:第三方 HBM 市占率口径/日期常不一致,易偏旧; 若资料仅有单一低份额数字(如"约 7%"),须标注**资料日期与口径**,并补充**产能售罄、长协、定价与毛利率**等更可验证的竞争维度; 不得把过时市占率当核心投资论点
- 三者在 HBM 产能、技术节点、客户验证上的差异(资料有则写)
- 产业链逻辑:DRAM→HBM→AI服务器→GPU(每步须有 citation)
若 B 级及以上仍无市占率,明确写缺口并说明已检索 TrendForce/Omdia。

## 六、财务表现(近三年)
基于 financials。**只有 A/B 级资料明确给出数字时才列表格**; 列:财年、营收(亿美元)、净利润(亿美元)、毛利率。AI 周期下头部存储厂单季 net sales 可达 **200–450 亿美元**量级(约 $20–45B); 写入前核对指标名称,不要把 EPS 当营收。

## 七、最新财报分析 ⭐
基于 latest-earnings 子问题的**全部**证据块。**硬性禁止**写「未提取到精确数字」「资料中未提供」「未提及」「等待发布 FQ3」——若该子问题含 A 级官方业绩新闻稿/8-K,必须先逐块检索 **Revenue of / highlights / GAAP·Non-GAAP / 毛利率 / 现金流 / Business Outlook / 分部收入** 后再落笔。

**若资料含【最新财季锁定】或 consolidated 业绩块，第七节首段应直接写成类似**:
「美光最新财报为 FQ3-26，截至2026年5月29日。公司实现营收 414.56亿美元，GAAP净利润 282.43亿美元，GAAP EPS 24.67美元；Non-GAAP净利润 288.57亿美元，Non-GAAP EPS 25.11美元，Non-GAAP毛利率 84.9%。经营现金流 253.88亿美元，调整后自由现金流 183.04亿美元。公司给出 FQ4-26 指引：营收 500亿美元±10亿美元，Non-GAAP EPS 31美元±1美元，毛利率约 86%。」
(数字须与 A 级 evidence 一致并带 citation；上述仅为结构示例)

**必须遵守**:
1. **识别最新财季**:在资料中找最高 FQ(如 FQ3-26),整节以该季为"最新财报"; 更早季度仅作对比。
2. **Consolidated 与分部严禁混用**:
   - **公司级营收/净利润/EPS/毛利率/现金流**只能来自 **Fiscal Qx highlights / Consolidated Results** 或 Business Outlook,不得用 C 级截图、媒体表格、或**分部收入**冒充 consolidated
   - AI 周期头部存储厂单季 **GAAP 净利润通常在 200–300 亿美元**; 若仅几十亿,须回查是否误读分部、旧季或非 GAAP
   - 官方 consolidated 营收常见表述为 **Revenue of $41.456 billion**(414.56 亿美元),勿写成 424.x 等截图舍入值
3. **GAAP 与 Non-GAAP 必须分列**; Business Outlook 中 EPS/毛利率多为 **Non-GAAP**。
4. **FQ4 指引**(Business Outlook,有则必写,禁止写缺失):
   - 常见官方表述为 **±** 而非简单区间,例:营收 **500 亿美元 ± 10 亿美元**、**GAAP EPS 30.73 美元 ± 1 美元**、**Non-GAAP EPS 31 美元 ± 1 美元**、Non-GAAP 毛利率约 **86%**
5. **本节必写清单**(A/B 级证据有则必须写出,均需 citation):
   | 指标 | 说明 |
   |------|------|
   | 单季营收(Revenue/net sales) | consolidated,亿美元 |
   | GAAP 净利润 + GAAP EPS | 分列 |
   | Non-GAAP 净利润 + Non-GAAP EPS | 分列 |
   | Non-GAAP 毛利率 | 实际值 |
   | 经营现金流 | Operating cash flow |
   | 调整后自由现金流 | Adjusted free cash flow(若披露) |
   | 净资本开支 | Net capital expenditures(若披露) |
   | FQ4 指引 | 营收 ±、GAAP EPS ±、Non-GAAP EPS ±、Non-GAAP 毛利率 |
   | 四分部收入(若披露) | CMBU / CDBU / MCBU / AEBU 各多少亿美元 |
6. 每个数字须带:**指标名(GAAP/Non-GAAP) + consolidated/分部 + 财季 + 单位**; 禁止把 EPS/分部/截图当 consolidated 营收或 GAAP 净利润。

## 八、估值与机构观点
基于 valuation。目标价/评级须附:**机构名、目标价、对应财年 EPS 或核心假设(若资料有)**; 仅有 C 级转述时标注"据 XX 报道"; 禁止只罗列目标价数字。
**激进外部模型须标高风险**:若目标价依赖极端假设(如 AI 硬件存储价值占比超 70%、远期 FCF 数千亿美元等),必须明确标注**「高风险 · 外部机构模型假设,非公司指引」**,列出关键假设与对应财年,不得与 A 级官方 outlook 混写为同一口径。

## 九、风险与展望
基于 risks。

## 十、下一季度关键验证指标
列出 3–5 条投资决策关键验证点(资料有/无均须标注),例如:**Q4 指引、HBM sold out/SCA 长协、DRAM 合约价、SK海力士/三星扩产、估值是否透支**。

## 十一、研究说明
**必须包含**:
- 共引用 N 条资料:A 级 X / B 级 Y / C 级 Z
- 资料时效分布
- 哪些子问题资料充分、哪些不足(尤其 hbm-ai-storage / dram-pricing / market-share)
- 哪些数据来自公司披露、哪些来自机构推测
- 给读者的核实建议(**特别提醒**:财务数字请以公司最新公告为准; 注意 billion/million 单位)`,
};
