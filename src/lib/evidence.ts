// Chunk-level citation 的地基：把一条 source 切成若干「证据块」（EvidenceChunk）。
// 目标：citation 从「引用第几份资料」升级成「引用第几份资料里的第几段」。
// 本文件只做纯切句/切块计算，不碰网络、prompt、verifier —— 主链路后续再接入。

import type { Tier } from './grader';

export type EvidenceChunk = {
  sourceIndex: number; // 与现有 FlatSource.globalIndex 对齐，1-based
  chunkIndex: number; // 该 source 内从 1 开始
  evidenceId: string; // `${sourceIndex}-${chunkIndex 补零到2位}`，例如 "3-02"
  tier: Tier;
  tierReason: string;
  title: string;
  url: string;
  text: string; // 送入 prompt / 前端展示 / verifier 核查的片段原文
  startOffset: number; // 在原始 source.content 中的字符起点
  endOffset: number; // 终点（暂不用于展示，为后续高亮/RAG 预留）
};

// 切块只需要 source 的这几个字段，不依赖 planner.ts 的 FlatSource，避免循环依赖
export type EvidenceSourceInput = {
  sourceIndex: number;
  tier: Tier;
  tierReason: string;
  title: string;
  url: string;
  content: string;
};

export type SplitEvidenceOptions = {
  sentencesPerChunk?: number; // 每个 chunk 合并几句话
  maxChunksPerSource?: number; // 每条 source 最多保留几个 chunk
  maxChunkChars?: number; // 单个 chunk 最多多少字，超出硬截断
};

const DEFAULT_OPTIONS: Required<SplitEvidenceOptions> = {
  sentencesPerChunk: 4,
  maxChunksPerSource: 2,
  maxChunkChars: 450,
};

// 中/英文句末标点或换行处切开；标点保留在句尾，分隔符本身丢弃
const SENTENCE_SPLIT_REGEX = /(?<=[。！？\.!?])\s*|\n+/;

export function formatEvidenceId(sourceIndex: number, chunkIndex: number): string {
  return `${sourceIndex}-${String(chunkIndex).padStart(2, '0')}`;
}

// "3-02" -> { sourceIndex: 3, chunkIndex: 2 }；格式不对返回 null。
// chunk 号严格要求两位数（对齐 formatEvidenceId 的 padStart(2)），
// 因此 "3-2" 不算合法 evidenceId —— 避免展示格式在系统里出现两种写法。
export function parseEvidenceId(evidenceId: string): {
  sourceIndex: number;
  chunkIndex: number;
} | null {
  const match = /^(\d+)-(\d{2,})$/.exec(evidenceId.trim());
  if (!match) return null;
  return { sourceIndex: parseInt(match[1], 10), chunkIndex: parseInt(match[2], 10) };
}

function splitIntoSentences(content: string): string[] {
  return content
    .split(SENTENCE_SPLIT_REGEX)
    .map((s) => s.trim())
    .filter(Boolean);
}

// 把一条 source 切成若干证据块。
// MVP 策略：按句号分句 -> 每 N 句合成一个 chunk -> 每条 source 最多留前 M 个 chunk。
// 不做关键词相关性排序（那是下一版优化），先把架构链路跑通。
export function splitEvidenceChunks(
  source: EvidenceSourceInput,
  options: SplitEvidenceOptions = {},
): EvidenceChunk[] {
  const { sentencesPerChunk, maxChunksPerSource, maxChunkChars } = {
    ...DEFAULT_OPTIONS,
    ...options,
  };

  const content = source.content.trim();
  if (!content) return [];

  const sentences = splitIntoSentences(content);
  if (sentences.length === 0) return [];

  const chunks: EvidenceChunk[] = [];
  let searchFrom = 0; // content.indexOf 的起始搜索位置，保证 offset 单调递增
  let sentenceCursor = 0;

  while (sentenceCursor < sentences.length && chunks.length < maxChunksPerSource) {
    const group = sentences.slice(sentenceCursor, sentenceCursor + sentencesPerChunk);
    sentenceCursor += sentencesPerChunk;

    let text = group.join(' ').trim();
    if (!text) continue;

    // 逐句在原文中定位，取「组内最后一句」的真实结束位置作为 endOffset。
    // 不能直接用 startOffset + text.length：text 是 join(' ') 拼出来的，
    // 句子之间插入的空格在原文里并不存在，会让 offset 相对原文产生漂移。
    let groupStart = -1;
    let cursor = searchFrom;
    for (const sentence of group) {
      const foundAt = content.indexOf(sentence, cursor);
      const at = foundAt === -1 ? cursor : foundAt;
      if (groupStart === -1) groupStart = at;
      cursor = at + sentence.length;
    }
    const startOffset = groupStart === -1 ? searchFrom : groupStart;
    let endOffset = cursor;

    if (text.length > maxChunkChars) {
      text = `${text.slice(0, maxChunkChars)}…`;
      endOffset = Math.min(endOffset, startOffset + maxChunkChars);
    }

    searchFrom = endOffset;

    const chunkIndex = chunks.length + 1;
    chunks.push({
      sourceIndex: source.sourceIndex,
      chunkIndex,
      evidenceId: formatEvidenceId(source.sourceIndex, chunkIndex),
      tier: source.tier,
      tierReason: source.tierReason,
      title: source.title,
      url: source.url,
      text,
      startOffset,
      endOffset,
    });
  }

  return chunks;
}
