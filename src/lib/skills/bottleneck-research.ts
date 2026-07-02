import type { Skill } from './types';

export const bottleneckResearchSkill: Skill = {
  id: 'bottleneck-research',
  name: '九步卡点研究',
  description: '资深产业链卡点研究分析师',
  source: 'builtin',

  subQuestions: [
    {
      id: 'scope',
      questionTemplate:
        '围绕 {topic} 做研究时,应覆盖哪些市场(A/HK/US/台日韩欧)、主题边界和 3-12 个月时间窗?',
      searchQueryTemplate: '{topic} A股 港股 美股 台股 日韩 欧洲 产业链 主题 最新',
      required: true,
      timeRange: 'year',
    },
    {
      id: 'system-change',
      questionTemplate:
        '{topic} 背后是什么技术或经济变化在驱动需求?旧设计在哪些指标上撑不住(带宽、功耗、良率、纯度、认证周期等)?',
      searchQueryTemplate: '{topic} 技术变化 需求驱动 带宽 功耗 良率 纯度 认证周期',
      required: true,
      timeRange: 'year',
    },
    {
      id: 'chain-map',
      questionTemplate:
        '{topic} 的完整产业链如何拆解:下游需求、系统集成、模块、芯片、工艺封测、设备测试、材料耗材、基础设施?',
      searchQueryTemplate: '{topic} 产业链 下游 系统集成 模块 芯片 封测 设备 材料 基础设施',
      required: true,
      timeRange: 'year',
    },
    {
      id: 'scarcity-layers',
      questionTemplate:
        '{topic} 产业链哪些层级最稀缺?是否存在供应商少、验证长、扩产难、认证严、产能预订等特征?',
      searchQueryTemplate: '{topic} 供应商少 验证周期 扩产难 认证 产能预订 瓶颈',
      required: true,
      timeRange: 'year',
    },
    {
      id: 'candidate-pool',
      questionTemplate:
        '{topic} 全球及 A/HK/US/台日韩欧相关上市或核心公司有哪些?至少广泛扫描 20 家,并按控制卡点/供应卡点/受益主题/弱控制/纯故事分类。',
      searchQueryTemplate: '{topic} 上市公司 供应商 龙头 产能 客户 订单 A股 港股 美股 台股 日本 韩国 欧洲',
      required: true,
      timeRange: 'year',
    },
    {
      id: 'evidence-scan',
      questionTemplate:
        '{topic} 候选公司有哪些公告、财报、交易所文件、电话会、监管文件、专利、官方订单等强证据?尽量收集至少 25 个来源。',
      searchQueryTemplate: '{topic} 公告 财报 年报 季报 交易所 电话会 专利 订单 环评',
      required: true,
      timeRange: 'year',
    },
    {
      id: 'ranking-factors',
      questionTemplate:
        '{topic} 候选公司如何按需求压力、距卡点远近、供应商集中度、扩产难度、证据质量、估值差、时机、风险排序?',
      searchQueryTemplate: '{topic} 需求 供应商集中度 扩产 估值 风险 机构观点',
      required: true,
      timeRange: '6months',
    },
    {
      id: 'bear-case',
      questionTemplate:
        '{topic} 的反方证据是什么:替代方案、竞品扩产、需求走弱、稀释、治理、地缘、估值已 price in?',
      searchQueryTemplate: '{topic} 替代方案 竞品扩产 需求走弱 稀释 治理 地缘风险 估值',
      required: true,
      timeRange: '6months',
    },
    {
      id: 'next-checks',
      questionTemplate:
        '{topic} 下一步最该核验哪些公告、指标、客户证据、产能证据、合同证据或监管文件?',
      searchQueryTemplate: '{topic} 最新公告 客户 合同 产能 项目 环评 招股书 年报',
      required: true,
      timeRange: '3months',
    },
  ],

  reportBody: `# 报告结构(严格按此输出,用 Markdown)

## 一、研究范围
基于 scope。明确市场范围(A/HK/US/台日韩欧中实际覆盖了哪些)、主题边界、默认 3-12 个月观察窗口。若资料或工具无法覆盖全部市场,必须标注"初步结论",并列出待核验路径。

## 二、故事到系统变化
基于 system-change。用大白话说明:什么技术/经济变化在驱动需求?旧设计哪里撑不住?优先讨论带宽、功耗、良率、纯度、认证周期、成本、交付周期等可验证指标。

## 三、产业链地图
基于 chain-map。按"下游需求 -> 系统集成 -> 模块 -> 芯片 -> 工艺封测 -> 设备测试 -> 材料耗材 -> 基础设施"逐层展开。每层列关键环节、代表公司、资料出处。

## 四、稀缺层排序
基于 scarcity-layers。先排层级,再排公司。判断标准包括供应商数量、验证周期、扩产难度、认证严格度、产能预订、客户锁定、资本开支强度。

## 五、候选池
基于 candidate-pool。先广泛扫描至少 20 家公司;若资料不足 20 家,明确说明缺口和待查市场。再筛到 3-7 家 Top 候选。必须用表格标注:
- 公司/市场/代码(如资料有)
- 所在层级
- 分类:控制卡点 / 供应卡点 / 受益主题 / 弱控制 / 纯故事
- 入选理由
- 主要证据编号

## 六、Top 候选证据卡
基于 evidence-scan。每个 Top 候选至少交代:
- 卡住的环节:用大白话回答"它到底约束什么"
- 至少 2 条具体证据
- 至少 1 条强来源:公告/交易所文件/年报季报/电话会/监管文件/专利/官方订单/环评
- 证据强度标签:Strong / Medium / Weak / Needs checking
- 什么情况说明判断错了

证据分级口径:
- 强:交易所文件、年报季报、电话会、官方订单/环评/专利
- 中:权威媒体、行业刊物、专业分析、交叉验证
- 弱:KOL、社媒、论坛、不明截图、纯股价异动

必须降权的红旗:单一客户传闻、社媒带涨、先融资后兑现、应收存货异常、毛利率不升、管理层喊主题但分部数据不变。

## 七、排序结论
基于 ranking-factors。按需求压力、距卡点远近、供应商集中度、扩产难度、证据质量、估值差、时机、风险给出排序。说明每一项是强证据、交叉验证还是待核验。

## 八、反方与证伪
基于 bear-case。逐条讲反方:替代方案、竞品扩产、需求走弱、稀释、治理、地缘、估值已 price in。每个 Top 候选都要写"什么情况说明判断错了"。

## 九、下一步核验清单
基于 next-checks。给出具体该查哪份公告、哪个指标、哪条客户/产能/合同证据。必须可执行,例如"查 2025 年报分部毛利率是否改善"、"核对某项目环评产能"、"寻找客户认证或订单公告"。

## 十、研究说明
必须包含:
- 本报告共引用 N 条资料:A 级 X / B 级 Y / C 级 Z
- 是否达到"至少 25 个来源"要求;未达到则写"初步结论"
- 是否达到"至少扫描 20 家公司"要求;未达到则写"初步结论"
- 哪些市场、公司、证据仍待核验
- 哪些结论来自一手披露,哪些只是二手分析或线索`,
};
