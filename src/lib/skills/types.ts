// Skill 改造为纯数据形式（JSON 可序列化），让用户能在 UI 里编辑并存 localStorage。
// 运行时由 prompt-builder.ts 把数据"渲染"成完整 prompt 调用 LLM。

import type { TimeRange } from '../search';
import type { ResearchProfileId } from '../research-profile';
import { detectResearchProfile } from '../research-profile';

// 子问题模板。questionTemplate 和 searchQueryTemplate 用 {topic} 占位符,
// 运行时被替换成真实研究主题。
export type SubQuestionTemplate = {
  id: string;
  questionTemplate: string;
  searchQueryTemplate: string;
  // 可选的"官方优先"补充检索 query（{topic} 占位符同上）。
  // 命中时会额外发起一次抓全文的检索，优先覆盖 SEC/交易所/公司官方披露，
  // 用于业务结构、客户集中度、财务数据这类最容易被二手摘要拼错的子问题。
  officialQueryTemplate?: string;
  // 配合 officialQueryTemplate：官方原文体量很大（10-K 动辄十几万字），
  // 不能只切文档开头，需要围绕这些关键词定位真正有数据的段落。
  focusKeywords?: string[];
  // 官方检索经常需要比普通检索更长的时间窗：例如客户集中度在 10-K 里，
  // 但普通子问题可能只查 6 个月。
  officialTimeRange?: TimeRange;
  officialMaxResults?: number;
  // 进入最终 prompt 前的证据块保底预算，避免高优先级子问题被全局 cap 挤掉。
  evidenceBudget?: number;
  // 子问题适用的公司画像。未配置表示所有公司类型都适用。
  profiles?: ResearchProfileId[];
  required: boolean;
  timeRange: TimeRange;
};

// 完整的 Skill 数据。
// 注意:这是数据,不是函数。所有运行时行为由 prompt-builder.ts 实现。
export type Skill = {
  id: string;
  name: string;
  description: string;
  source: 'builtin' | 'custom';
  subQuestions: SubQuestionTemplate[];
  // 用户可编辑的"报告中段"。固定头尾在 prompt-builder.ts 里。
  reportBody: string;
};

// 渲染后的子问题(运行时用)。区分模板和实例。
export type SubQuestion = {
  id: string;
  question: string;
  searchQuery: string;
  officialSearchQuery?: string;
  focusKeywords: string[];
  officialTimeRange?: TimeRange;
  officialMaxResults?: number;
  evidenceBudget?: number;
  required: boolean;
  timeRange: TimeRange;
};

// 把子问题模板渲染成实例
export function renderSubQuestion(template: SubQuestionTemplate, topic: string): SubQuestion {
  return {
    id: template.id,
    question: template.questionTemplate.replace(/\{topic\}/g, topic),
    searchQuery: template.searchQueryTemplate.replace(/\{topic\}/g, topic),
    officialSearchQuery: template.officialQueryTemplate?.replace(/\{topic\}/g, topic),
    focusKeywords: template.focusKeywords ?? [],
    officialTimeRange: template.officialTimeRange,
    officialMaxResults: template.officialMaxResults,
    evidenceBudget: template.evidenceBudget,
    required: template.required,
    timeRange: template.timeRange,
  };
}

export function renderAllSubQuestions(skill: Skill, topic: string): SubQuestion[] {
  const profile = detectResearchProfile(topic);
  return skill.subQuestions
    .filter((t) => !t.profiles || t.profiles.includes(profile.id))
    .map((t) => renderSubQuestion(t, topic));
}
