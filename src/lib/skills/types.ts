// Skill 改造为纯数据形式（JSON 可序列化），让用户能在 UI 里编辑并存 localStorage。
// 运行时由 prompt-builder.ts 把数据"渲染"成完整 prompt 调用 LLM。

import type { TimeRange } from '../search';

// 子问题模板。questionTemplate 和 searchQueryTemplate 用 {topic} 占位符,
// 运行时被替换成真实研究主题。
export type SubQuestionTemplate = {
  id: string;
  questionTemplate: string;
  searchQueryTemplate: string;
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
  required: boolean;
  timeRange: TimeRange;
};

// 把子问题模板渲染成实例
export function renderSubQuestion(template: SubQuestionTemplate, topic: string): SubQuestion {
  return {
    id: template.id,
    question: template.questionTemplate.replace(/\{topic\}/g, topic),
    searchQuery: template.searchQueryTemplate.replace(/\{topic\}/g, topic),
    required: template.required,
    timeRange: template.timeRange,
  };
}

export function renderAllSubQuestions(skill: Skill, topic: string): SubQuestion[] {
  return skill.subQuestions.map((t) => renderSubQuestion(t, topic));
}
