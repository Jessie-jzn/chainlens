import type { Skill } from './types';

// 产业链分析 Skill —— 数据形式
export const industryChainSkill: Skill = {
  id: 'industry-chain',
  name: '产业链分析',
  description: '资深产业链研究分析师',
  source: 'builtin',

  subQuestions: [
    {
      id: 'upstream',
      questionTemplate: '{topic} 的上游有哪些关键材料、设备、零部件?分别由哪些公司供应?',
      searchQueryTemplate: '{topic} 上游 关键材料 设备 供应商',
      officialQueryTemplate:
        '{topic} 10-K annual report suppliers raw materials production equipment supply chain SEC filing OR {topic} 年报 供应商 原材料 生产设备 供应链 官方披露',
      focusKeywords: [
        'suppliers',
        'supply chain',
        'raw materials',
        'production equipment',
        'limited number of suppliers',
        'single supplier',
        'multiple sources of supply',
        'shortages',
        '供应商',
        '供应链',
        '原材料',
        '生产设备',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 5,
      evidenceBudget: 8,
      required: true,
      timeRange: 'year',
    },
    {
      id: 'midstream',
      questionTemplate: '{topic} 的中游制造环节有哪些主要厂商?全球市场份额情况?',
      searchQueryTemplate: '{topic} TrendForce DRAM HBM 市场份额 制造厂商 三星 海力士 2026',
      officialQueryTemplate:
        '{topic} 10-K competition competitors market share DRAM HBM Samsung SK hynix SEC filing OR {topic} 年报 竞争对手 市场份额 官方披露',
      focusKeywords: [
        'Competition',
        'competitors',
        'market share',
        'Samsung',
        'SK hynix',
        'DRAM',
        'NAND',
        'HBM',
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
      id: 'downstream',
      questionTemplate: '{topic} 的下游应用领域有哪些?主要客户是谁?',
      searchQueryTemplate: '{topic} 下游应用 HBM NVIDIA 云厂商 主要客户 数据中心',
      officialQueryTemplate:
        '{topic} 10-K customer concentration major customer end market SEC filing OR {topic} 年报 前五大客户 客户集中度 终端市场 官方披露',
      focusKeywords: [
        'customer concentration',
        'major customer',
        'Certain Concentrations',
        'ten largest customers',
        'top ten customers',
        'end market',
        'data center',
        'NVIDIA',
        'HBM',
        'cloud',
        'net revenue',
        '大客户',
        '客户集中度',
        '终端市场',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 5,
      evidenceBudget: 8,
      required: true,
      timeRange: 'year',
    },
    {
      id: 'bottleneck',
      questionTemplate: '{topic} 产业链中最关键的卡点环节是什么?为什么?',
      searchQueryTemplate: '{topic} 产业链 卡脖子 关键技术 瓶颈',
      officialQueryTemplate:
        '{topic} 10-K risks manufacturing technology capacity constraints SEC filing OR {topic} 年报 技术风险 产能 制造 瓶颈 官方披露',
      focusKeywords: [
        'risk factors',
        'manufacturing',
        'technology',
        'capacity',
        'shortage',
        'bottleneck',
        'yield',
        'advanced',
        '卡脖子',
        '瓶颈',
        '产能',
        '技术壁垒',
      ],
      officialTimeRange: 'year',
      officialMaxResults: 5,
      evidenceBudget: 6,
      required: true,
      timeRange: 'year',
    },
    {
      id: 'dram-pricing',
      questionTemplate: '{topic} DRAM/HBM ASP 和合约价近期走势如何?',
      searchQueryTemplate: '{topic} DRAM ASP HBM 合约价 现货价 TrendForce 2026',
      evidenceBudget: 6,
      required: true,
      timeRange: '3months',
    },
    {
      id: 'china',
      questionTemplate: '{topic} 的 A 股相关上市公司有哪些?各自业务占比情况?国产替代进展?',
      searchQueryTemplate: '{topic} A股 上市公司 国产替代 最新进展',
      evidenceBudget: 6,
      required: true,
      timeRange: '6months',
    },
    {
      id: 'risks',
      questionTemplate: '{topic} 行业当前面临哪些主要风险?未来增长点在哪里?',
      searchQueryTemplate: '{topic} 行业风险 增长前景 趋势 最新',
      evidenceBudget: 4,
      required: false,
      timeRange: '3months',
    },
  ],

  // 报告结构 —— 这是用户在编辑器里能改的"中段"
  reportBody: `# 报告结构(严格按此输出,用 Markdown)

## 一、概述
2-3 句说明 {topic} 是什么、为什么值得关注。

## 二、上游:关键材料与设备
基于子问题 upstream 的资料。

## 三、中游:主要厂商与市场格局
基于子问题 midstream 的资料。**若 TrendForce 等 B 级资料有 DRAM/HBM 市占率,必须列出并标注"截至 [资料日期]"**; 说明三星/SK 海力士/目标公司的相对位置。

## 四、下游:应用场景与主要客户
基于子问题 downstream 的资料。AI/HBM 场景须单独说明(NVIDIA/CSP 等; 未披露须标注)。

## 五、DRAM/HBM 定价
基于 dram-pricing 子问题。ASP/合约价/现货价,资料有则写。

## 六、产业链关键卡点
基于子问题 bottleneck,重点分析最薄弱环节。

## 七、A 股相关标的
基于子问题 china。**重点标注时效** —— 业务占比、营收数据必须写"截至 X 季度"或资料发布日。

## 八、风险与展望
基于子问题 risks。

## 九、研究说明
**必须包含**:
- 本报告共引用 N 条资料,其中 A 级 X 条,B 级 Y 条,C 级 Z 条
- 资料时效分布:例如"资料发布日期集中在 2025-2026 年"
- 哪些子问题资料充分、哪些资料不足
- 哪些数据来自公司披露、哪些来自机构推测
- 给读者的核实建议`,
};
