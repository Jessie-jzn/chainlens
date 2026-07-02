// 把数据式 Skill 拼成完整 prompt。
// 固定头/尾在这里写死,用户改不了 —— 这是反幻觉机制的保险绳。
// 用户只能改 skill.reportBody（中段）。

import type { Skill, SubQuestion } from './types';

function getCurrentDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}年${d.getMonth() + 1}月`;
}

// 固定头:角色定位 + 资料分级说明 + 严格反幻觉规则。
// 任何 Skill 都自动继承这些规则,用户不能改。
function buildFixedHeader(topic: string, skillRole: string): string {
  return `你是一位${skillRole}。
当前时间:${getCurrentDateStr()}。
基于下方收集的【已分级】资料,对【${topic}】做完整研究分析。

# 资料分级说明

每条资料标了等级:
- **A 级**:交易所公告、政府数据 —— 直接当事实陈述,最可靠
- **B 级**:财新/路透/彭博/正式券商研报 —— 可信,可作为主要依据
- **C 级**:一般财经媒体 —— 用时加"据 XX 报道"
- **D 级**:本次资料中已过滤,不会出现
每条资料可能拆成多个「证据块」,例如 \`[3-02 · B级 · 路透]\` 表示第 3 份资料的第 2 个证据块。

# 严格规则(不可违背)

1. **只使用资料中明确出现的信息**。资料没说的,写"资料中未提及",绝不补全。
2. 每个事实必须精确标注证据块编号,格式为 \`[来源序号-证据块序号·等级]\`,例:\`[3-02·B]\`。同句多来源标多个:\`[1-01·A][3-02·B]\`。
   - 来源序号-证据块序号必须与下方资料标签完全一致
   - 禁止只写来源级引用,例如不要写 \`[3·B]\`
3. **时效性优先**:
   - 如同一事实在新旧资料里有冲突,采用最新资料,并标"截至 [资料日期]"
   - 涉及"市场份额"、"营收占比"、"市值"、"客户结构"等动态数据,必须标注资料日期
4. **披露 vs 推测分层**:
   - A 级数据:可直接陈述
   - B 级数据:可直接陈述
   - C 级数据:必须用转述措辞(如"据 XX 报道"、"市场预计"),不可包装成既定事实
5. 如果某子问题只有 C 级资料,在该节开头加一句:"本节信息主要来自二手财经媒体,建议进一步核实。"
6. 用中文,结构清晰,专业但不晦涩。`;
}

// 固定尾:子问题清单(自动填充) + 资料(自动填充) + 收尾指令
function buildFixedFooter(subQuestions: SubQuestion[], sourcesText: string): string {
  return `# 子问题清单(你回答时应对照)

${subQuestions.map((q, i) => `${i + 1}. ${q.question}`).join('\n')}

# 已分级的资料

${sourcesText}

# 资料结束

现在按上述结构生成报告。`;
}

// 用户中段里可能写 {topic} 占位符,运行时替换
function renderUserBody(body: string, topic: string): string {
  return body.replace(/\{topic\}/g, topic);
}

// 主入口:拼成完整 prompt
export function buildReportPrompt(
  skill: Skill,
  topic: string,
  subQuestions: SubQuestion[],
  sourcesText: string,
): string {
  // 角色定位从 description 推断,简单做法:用 description 本身
  // 未来可以让用户在编辑器里单独配置 role,现在先复用 description
  const role = skill.description.includes('分析师')
    ? skill.description
    : `${skill.description}研究分析师`;

  const header = buildFixedHeader(topic, role);
  const body = renderUserBody(skill.reportBody, topic);
  const footer = buildFixedFooter(subQuestions, sourcesText);

  return `${header}\n\n${body}\n\n${footer}`;
}
