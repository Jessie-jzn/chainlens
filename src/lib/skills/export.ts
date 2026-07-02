// 把 Skill 导出为人可读的 Markdown 文本(不是机器格式)。
// 给用户分享到微信/飞书/Notion 等场景使用。
// 不要反向解析这个文本 —— 它是给人看的,不是给机器看的。

import type { Skill } from './types';

// 子问题 id → 人话标签。覆盖内置 Skill 的所有 id。
// 用户自定义的 id 会兜底用 id 本身,不破。
const SUBQ_LABELS: Record<string, string> = {
  // 产业链分析
  upstream: '上游',
  midstream: '中游',
  downstream: '下游',
  bottleneck: '关键卡点',
  china: 'A 股标的',
  risks: '风险展望',
  // 公司研究
  business: '业务结构',
  customers: '主要客户',
  suppliers: '供应商',
  competitors: '竞争格局',
  financials: '财务表现',
  'latest-earnings': '最新财报',
  valuation: '估值评级',
  // 九步卡点研究
  scope: '研究范围',
  'system-change': '系统变化',
  'chain-map': '产业链地图',
  'scarcity-layers': '稀缺层',
  'candidate-pool': '候选池',
  'evidence-scan': '证据扫描',
  'ranking-factors': '排序因子',
  'bear-case': '反方证据',
  'next-checks': '下一步核验',
};

function labelFor(id: string): string {
  return SUBQ_LABELS[id] || id;
}

// 从 reportBody 里提取章节标题(以 "## " 开头的行)
// 用于在导出文本里只列章节标题,不列正文
function extractSectionHeadings(reportBody: string): string[] {
  const headings: string[] = [];
  const lines = reportBody.split('\n');
  for (const line of lines) {
    const m = line.match(/^##\s+(.+)$/);
    if (m) {
      headings.push(m[1].trim());
    }
  }
  return headings;
}

export function exportSkillAsText(skill: Skill): string {
  const subQs = skill.subQuestions;
  const headings = extractSectionHeadings(skill.reportBody);

  const subQList = subQs
    .map((sq, i) => {
      const label = labelFor(sq.id);
      return `${i + 1}. **${label}** — ${sq.questionTemplate}`;
    })
    .join('\n');

  const sectionList =
    headings.length > 0
      ? headings.join('\n')
      : '(报告结构未定义)';

  return `# ${skill.name}

> ${skill.description}

## 研究范围:${subQs.length} 个子问题

${subQList}

## 报告章节

${sectionList}

---

*由 Chainlens 导出 · 反幻觉机制(来源分级 / 句子级 citation / 反向核查)由系统强制保障*`;
}
