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
      required: true,
      timeRange: 'year',
    },
    {
      id: 'customers',
      questionTemplate: '{topic} 的主要客户有哪些?前五大客户依赖度如何?',
      searchQueryTemplate: '{topic} 主要客户 大客户 客户集中度',
      required: true,
      timeRange: '6months',
    },
    {
      id: 'suppliers',
      questionTemplate: '{topic} 的主要供应商和上游来源是什么?',
      searchQueryTemplate: '{topic} 主要供应商 上游 原材料',
      required: true,
      timeRange: 'year',
    },
    {
      id: 'competitors',
      questionTemplate: '{topic} 的主要竞争对手是谁?市场地位如何?',
      searchQueryTemplate: '{topic} 同业 市占率 行业格局',
      required: true,
      timeRange: '6months',
    },
    {
      id: 'financials',
      questionTemplate: '{topic} 近三年的营收、净利润、毛利率趋势如何?',
      searchQueryTemplate: '{topic} 财报点评 年度业绩 营收 净利润',
      required: true,
      timeRange: '6months',
    },
    {
      id: 'latest-earnings',
      questionTemplate: '{topic} 最新一期财报有哪些业绩亮点和风险信号?是否超预期或不及预期?',
      searchQueryTemplate: '{topic} 季报点评 业绩超预期 不及预期',
      required: true,
      timeRange: '3months',
    },
    {
      id: 'valuation',
      questionTemplate: '{topic} 当前估值水平如何?卖方机构有哪些评级?',
      searchQueryTemplate: '{topic} 估值 市盈率 PE 机构评级 目标价',
      required: true,
      timeRange: '3months',
    },
    {
      id: 'risks',
      questionTemplate: '{topic} 当前面临哪些主要风险?未来增长点在哪里?',
      searchQueryTemplate: '{topic} 风险 增长点 展望',
      required: true,
      timeRange: '3months',
    },
  ],

  reportBody: `# 报告结构(严格按此输出,用 Markdown)

## 一、公司概览
2-3 句说明 {topic} 是做什么的、行业地位、为什么值得关注。

## 二、业务结构
基于子问题 business 的资料。**用表格列出各业务线 + 收入占比**。

## 三、客户与供应商
基于 customers + suppliers 的资料。重点:客户集中度、是否有"大客户依赖"风险。

## 四、竞争格局
基于 competitors 的资料。说清楚公司在行业中的位置(龙头/二线/追赶者)。

## 五、财务表现(近三年)
基于 financials 的资料。**用表格列出三年营收 / 净利润 / 毛利率**,并简要点评趋势。

## 六、最新财报分析  ⭐ 重点
基于 latest-earnings 的资料。这部分要写**有信息密度的分析**,不是数字搬运。包括:
- **业绩亮点**:哪些指标超预期、为什么
- **风险信号**:哪些指标恶化、是否一次性
- **管理层指引**:电话会/业绩说明会有哪些重要表态
- **市场反应**:财报后股价、机构调整评级情况

## 七、估值与机构观点
基于 valuation 的资料。当前 PE/PB、与历史/同业比较、卖方目标价区间。

## 八、风险与展望
基于 risks 的资料。

## 九、研究说明
**必须包含**:
- 共引用 N 条资料:A 级 X / B 级 Y / C 级 Z
- 资料时效分布
- 哪些子问题资料充分、哪些不足
- 哪些数据来自公司披露、哪些来自机构推测
- 给读者的核实建议(**特别提醒**:财务数据请以公司最新公告为准)`,
};
