import type { Tier } from './grader';
import { formatEvidenceId } from './evidence';

// 兼容旧格式 [3·B]（source-level）与新格式 [3-02·B]（chunk-level）。
// chunk 位用宽松的 \d+ 而非严格两位数：这里解析的是 LLM 输出的自由文本，
// 模型很可能漏写补零（写成 [3-2·B]），若解析过严会让这条引用直接从统计里消失。
// 标准化的两位数 evidenceId 交给 formatEvidenceId() 在解析后重建。
export const CITATION_REGEX = /\[(\d+)(?:-(\d+))?\s*·\s*([A-D])\]/g;

export type CitationRef = {
  index: number; // sourceIndex
  tier: Tier;
  chunkIndex?: number; // 有值 = chunk-level citation
  evidenceId?: string; // chunkIndex 存在时才有，例如 "3-02"
};

export type CitedClaim = {
  text: string;
  citations: CitationRef[];
};

const FACT_PATTERN = /\d+%|\d+[\d,.]*\s*(亿|万|美元|元|倍)|占.{0,8}份额|营收|净利润|市值/;

// 从报告里抽取带 [N·等级] 或 [N-CC·等级] 标注的句子
export function extractCitedClaims(report: string): CitedClaim[] {
  const chunks = report.split(/(?<=[。！？\.!?])\s*|\n+/);
  const claims: CitedClaim[] = [];

  for (const chunk of chunks) {
    const text = chunk.trim();
    if (text.length < 8) continue;

    CITATION_REGEX.lastIndex = 0;
    if (!CITATION_REGEX.test(text)) continue;

    const citations: CitationRef[] = [];
    CITATION_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = CITATION_REGEX.exec(text)) !== null) {
      const index = parseInt(match[1], 10);
      const tier = match[3] as Tier;
      const chunkIndexStr = match[2];

      if (chunkIndexStr !== undefined) {
        const chunkIndex = parseInt(chunkIndexStr, 10);
        citations.push({ index, tier, chunkIndex, evidenceId: formatEvidenceId(index, chunkIndex) });
      } else {
        citations.push({ index, tier });
      }
    }

    if (citations.length > 0) {
      claims.push({ text, citations });
    }
  }

  return claims;
}

// 含具体数字/比例但无 citation 的句子
export function findUncitedFactSentences(report: string): string[] {
  const chunks = report.split(/(?<=[。！？\.!?])\s*|\n+/);
  const uncited: string[] = [];

  for (const chunk of chunks) {
    const text = chunk.trim();
    if (text.length < 12) continue;
    if (text.startsWith('#')) continue;

    CITATION_REGEX.lastIndex = 0;
    if (CITATION_REGEX.test(text)) continue;
    if (!FACT_PATTERN.test(text)) continue;

    uncited.push(text);
  }

  return uncited;
}

// 抽样优先选含数字的标注句
export function pickSampleClaims(claims: CitedClaim[], n: number): CitedClaim[] {
  const withNumbers = claims.filter((c) => /\d/.test(c.text));
  const without = claims.filter((c) => !/\d/.test(c.text));
  return [...withNumbers, ...without].slice(0, n);
}

// 从 claim 文本里抽关键词，供来源截断时定位片段
export function extractKeywords(text: string): string[] {
  const words = text.match(/[\u4e00-\u9fff]{2,6}|[A-Za-z]{3,}/g) ?? [];
  const stop = new Set(['公司', '行业', '市场', '目前', '相关', '主要', '报告', '分析', '产业链']);
  return [...new Set(words.filter((w) => !stop.has(w)))].slice(0, 8);
}
