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

// 第三道硬上限：不管资料条数多少，整份 prompt 最多塞这么多 evidence chunk。
// 前两道限制（每条 source 最多几个 chunk / 单个 chunk 最多几字）只能约束「单条 source」，
// 挡不住「资料条数本身变多」导致的线性膨胀（15 条 × 2 → 100 条 × 2），所以需要一个全局总量闸门。
// company-research evidenceBudget 合计约 79；留余量给 industry-chain。
export const MAX_TOTAL_EVIDENCE_CHUNKS = 95;

// 官方原文（Tavily raw_content + 关键词定位）按窗口分别切块后合并；
// 每个窗口最多 2 块，整条 source 合计最多 6 块。
export const OFFICIAL_RAW_CHUNK_OPTIONS: SplitEvidenceOptions = {
  sentencesPerChunk: 4,
  maxChunksPerSource: 6,
  maxChunkChars: 650,
};

// 业绩新闻稿：每个 regex 窗口/章节单独成块，避免按句切分截断 Revenue/Outlook
export const EARNINGS_SECTION_CHUNK_OPTIONS: SplitEvidenceOptions = {
  maxChunksPerSource: 14,
  maxChunkChars: 1400,
};

// 年度财务表/10-K 窗口通常是长表格，普通 650 字窗口容易把 Net sales、Net income、
// Operating cash flow 切散。保留为较大的单块，交给 Financial Fact Ledger 做结构化抽取。
export const ANNUAL_FINANCIAL_CHUNK_OPTIONS: SplitEvidenceOptions = {
  maxChunksPerSource: 12,
  maxChunkChars: 2600,
};

export function splitSegmentsAsSingleChunks(
  source: EvidenceSourceInput,
  segments: string[],
  options: SplitEvidenceOptions = {},
): EvidenceChunk[] {
  const { maxChunksPerSource, maxChunkChars } = {
    ...EARNINGS_SECTION_CHUNK_OPTIONS,
    maxChunksPerSource: EARNINGS_SECTION_CHUNK_OPTIONS.maxChunksPerSource ?? 14,
    maxChunkChars: EARNINGS_SECTION_CHUNK_OPTIONS.maxChunkChars ?? 1400,
    ...options,
  };

  const chunks: EvidenceChunk[] = [];
  for (const segment of segments) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    if (chunks.length >= maxChunksPerSource) break;

    let text = trimmed;
    if (text.length > maxChunkChars) {
      text = `${text.slice(0, maxChunkChars)}…`;
    }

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
      startOffset: 0,
      endOffset: text.length,
    });
  }

  return chunks;
}

const OFFICIAL_WINDOW_CHUNK_OPTIONS: SplitEvidenceOptions = {
  sentencesPerChunk: 4,
  maxChunksPerSource: 2,
  maxChunkChars: 650,
};

const TIER_RANK: Record<Tier, number> = { A: 0, B: 1, C: 2, D: 3 };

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

// 把多个互不相邻的文本段（如官方文档的关键词窗口）分别切块后合并。
// 每个 segment 独立走 splitEvidenceChunks，避免跨段切句把不相关句子缝进同一 chunk。
export function splitEvidenceChunksFromSegments(
  source: EvidenceSourceInput,
  segments: string[],
  options: SplitEvidenceOptions = {},
): EvidenceChunk[] {
  const { maxChunksPerSource } = { ...DEFAULT_OPTIONS, ...options };
  const chunks: EvidenceChunk[] = [];

  for (const segment of segments) {
    const trimmed = segment.trim();
    if (!trimmed) continue;

    const segmentChunks = splitEvidenceChunks(
      { ...source, content: trimmed },
      OFFICIAL_WINDOW_CHUNK_OPTIONS,
    );

    for (const c of segmentChunks) {
      if (chunks.length >= maxChunksPerSource) return chunks;
      const chunkIndex = chunks.length + 1;
      chunks.push({
        ...c,
        chunkIndex,
        evidenceId: formatEvidenceId(source.sourceIndex, chunkIndex),
      });
    }
  }

  return chunks;
}

// 数字密集块 = 财报语句/报表行，是 ledger 抽取的目标；纯叙述块（管理层评论、行业分析）
// 数字很少，送 LLM 抽取几乎零产出。用它做抽取预筛和报告 prompt 压缩判定。
export function isNumberDenseChunk(chunk: EvidenceChunk): boolean {
  const numbers = chunk.text.match(/\d[\d,]*\.?\d*/g) ?? [];
  if (numbers.length < 6) return false;
  return /\$[\d,.]+\s*(?:billion|million)|net sales|gross margin|per (?:diluted )?share|business outlook|percent of revenue|net income|cash (?:flow|provided)|capital expenditures/i.test(
    chunk.text,
  );
}

// 全局裁剪：当所有 source 切出的 chunk 总数超过上限时，按来源等级优先保留
// （A 级优先，B 级其次，C 级最后），同级内保持原始顺序（先到先得），
// 而不是简单粗暴地砍掉数组尾部——避免砍掉的恰好是排在后面但等级更高的证据。
export function capTotalEvidenceChunks(
  chunks: EvidenceChunk[],
  maxTotal: number = MAX_TOTAL_EVIDENCE_CHUNKS,
): EvidenceChunk[] {
  if (chunks.length <= maxTotal) return chunks;

  const keepIds = new Set(
    chunks
      .map((chunk, seq) => ({ chunk, seq }))
      .sort((a, b) => {
        const tierDiff = TIER_RANK[a.chunk.tier] - TIER_RANK[b.chunk.tier];
        return tierDiff !== 0 ? tierDiff : a.seq - b.seq;
      })
      .slice(0, maxTotal)
      .map((x) => x.chunk.evidenceId),
  );

  // filter 而非重新拼接排序结果，是为了保留 chunk 在原 source 顺序里的相对位置，
  // 方便调用方（planner.ts）按 source 分组渲染 prompt 文本。
  return chunks.filter((c) => keepIds.has(c.evidenceId));
}
