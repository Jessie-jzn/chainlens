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
      required: true,
      timeRange: 'year',
    },
    {
      id: 'midstream',
      questionTemplate: '{topic} 的中游制造环节有哪些主要厂商?全球市场份额情况?',
      searchQueryTemplate: '{topic} 制造厂商 全球市场份额 最新',
      required: true,
      timeRange: '6months',
    },
    {
      id: 'downstream',
      questionTemplate: '{topic} 的下游应用领域有哪些?主要客户是谁?',
      searchQueryTemplate: '{topic} 下游应用 主要客户',
      required: true,
      timeRange: 'year',
    },
    {
      id: 'bottleneck',
      questionTemplate: '{topic} 产业链中最关键的卡点环节是什么?为什么?',
      searchQueryTemplate: '{topic} 产业链 卡脖子 关键技术 瓶颈',
      required: true,
      timeRange: 'year',
    },
    {
      id: 'china',
      questionTemplate: '{topic} 的 A 股相关上市公司有哪些?各自业务占比情况?国产替代进展?',
      searchQueryTemplate: '{topic} A股 上市公司 国产替代 最新进展',
      required: true,
      timeRange: '6months',
    },
    {
      id: 'risks',
      questionTemplate: '{topic} 行业当前面临哪些主要风险?未来增长点在哪里?',
      searchQueryTemplate: '{topic} 行业风险 增长前景 趋势 最新',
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
基于子问题 midstream 的资料。**重点标注时效** —— 市场份额数据必须写"截至 X 年 X 月"。

## 四、下游:应用场景与主要客户
基于子问题 downstream 的资料。

## 五、产业链关键卡点
基于子问题 bottleneck,重点分析最薄弱环节。

## 六、A 股相关标的
基于子问题 china。**重点标注时效** —— 业务占比、营收数据必须写"截至 X 季度"或资料发布日。

## 七、风险与展望
基于子问题 risks。

## 八、研究说明
**必须包含**:
- 本报告共引用 N 条资料,其中 A 级 X 条,B 级 Y 条,C 级 Z 条
- 资料时效分布:例如"资料发布日期集中在 2025-2026 年"
- 哪些子问题资料充分、哪些资料不足
- 哪些数据来自公司披露、哪些来自机构推测
- 给读者的核实建议`,
};
