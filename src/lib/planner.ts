import { tavilySearch, type SearchResult, type SearchOptions } from './search';
import { cacheKey, searchCache } from './cache';

export async function cachedTavilySearch(
  query: string,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const { maxResults = 8, timeRange = 'year' } = options;
  const key = cacheKey('search', query, timeRange, String(maxResults));
  const hit = searchCache.get(key);
  if (hit) return hit.map((r) => ({ ...r }));

  const results = await tavilySearch(query, options);
  searchCache.set(key, results);
  return results;
}
import { gradeSources, type GradedSource, type Tier } from './grader';
import { inferDate, type DateInfo } from './date-infer';
import { filterGarbage } from './garbage-detect';
import { splitEvidenceChunks, type EvidenceChunk } from './evidence';
import type { SubQuestion } from './skills/types';

export type SubQuestionResult = {
  subQuestion: SubQuestion;
  sources: GradedSource[]; // 已分级
};

export type SearchAllResult = {
  results: SubQuestionResult[];
  garbageRemoved: number;
};

// 并行搜索所有子问题
export async function searchAllSubQuestions(
  subQuestions: SubQuestion[],
  onProgress?: (completed: number, total: number, latestId: string) => void,
): Promise<SearchAllResult> {
  let completed = 0;
  const total = subQuestions.length;

  const results = await Promise.all(
    subQuestions.map(async (sq) => {
      try {
        const sources = await cachedTavilySearch(sq.searchQuery, {
          maxResults: 8,
          timeRange: sq.timeRange ?? 'year',
        });
        // 这里先返回未分级的，下一步统一分级
        completed++;
        onProgress?.(completed, total, sq.id);
        return { subQuestion: sq, rawSources: sources };
      } catch {
        completed++;
        onProgress?.(completed, total, sq.id);
        return { subQuestion: sq, rawSources: [] as SearchResult[] };
      }
    }),
  );

  // 每个子问题各自做乱码过滤,保留子问题对应关系
  let garbageRemoved = 0;
  const cleanedResults = results.map((r) => {
    const { kept, removed } = filterGarbage(r.rawSources);
    garbageRemoved += removed.length;
    return { subQuestion: r.subQuestion, rawSources: kept };
  });

  if (garbageRemoved > 0) {
    console.log(`[planner] 过滤了 ${garbageRemoved} 条乱码资料`);
  }

  // 平铺并分级
  const allSources = cleanedResults.flatMap((r) => r.rawSources);
  const allGraded = await gradeSources(allSources);

  // 映射回子问题
  let cursor = 0;
  const mappedResults = cleanedResults.map((r) => {
    const count = r.rawSources.length;
    const graded = allGraded.slice(cursor, cursor + count);
    cursor += count;
    return { subQuestion: r.subQuestion, sources: graded };
  });

  return { results: mappedResults, garbageRemoved };
}

// 过滤策略：D 级不进入 LLM prompt（B 方案），但仍在前端参考资料区展示。
export function filterForLLM(results: SubQuestionResult[]): SubQuestionResult[] {
  return results.map((r) => ({
    ...r,
    sources: r.sources.filter((s) => s.tier !== 'D'),
  }));
}

export type FlatSource = GradedSource & {
  globalIndex: number;
  subQuestionId: string;
  dateInfo: DateInfo;
};

// 合并 A/B/C（带 citation 序号）与 D 级（仅展示、不参与生成）。
export function buildDisplaySources(
  allResults: SubQuestionResult[],
  promptSources: FlatSource[],
): FlatSource[] {
  const indexedUrls = new Set(promptSources.map((s) => s.url));
  const display: FlatSource[] = [...promptSources];

  for (const r of allResults) {
    for (const s of r.sources) {
      if (s.tier !== 'D' || indexedUrls.has(s.url)) continue;
      indexedUrls.add(s.url);
      display.push({
        ...s,
        globalIndex: 0,
        subQuestionId: r.subQuestion.id,
        dateInfo: inferDate(`${s.title} ${s.content}`, s.publishedDate),
      });
    }
  }

  return display;
}

// 单个 evidence chunk 在 prompt 里的展示块：[3-01 · B级 · 路透] + 标题/日期/URL/证据文本
function formatEvidenceBlock(chunk: EvidenceChunk, dateInfo: DateInfo): string {
  const date = dateInfo.source !== 'unknown' ? dateInfo.date : undefined;
  const dateLine = date ? `日期: ${date}\n` : '';
  return `[${chunk.evidenceId} · ${chunk.tier}级 · ${chunk.tierReason}]
标题: ${chunk.title}
URL: ${chunk.url}
${dateLine}证据: ${chunk.text}`;
}

// 格式化资料给 LLM。资料先切成 evidence chunk 再入 prompt，让 LLM 引用到「第几份资料的第几段」
// 而不是只能引用到「第几份资料」。每条 source 默认最多 2 个 chunk，控制 prompt 体量。
export function formatEvidenceForPrompt(results: SubQuestionResult[]): {
  text: string;
  flatSources: FlatSource[];
  evidenceChunks: EvidenceChunk[];
} {
  let globalIndex = 0;
  const flatSources: FlatSource[] = [];
  const evidenceChunks: EvidenceChunk[] = [];

  const sections = results.map((r) => {
    const sourcesText = r.sources
      .map((s) => {
        globalIndex++;
        const dateInfo = inferDate(`${s.title} ${s.content}`, s.publishedDate);
        flatSources.push({
          ...s,
          globalIndex,
          subQuestionId: r.subQuestion.id,
          dateInfo,
        });

        const chunks = splitEvidenceChunks({
          sourceIndex: globalIndex,
          tier: s.tier,
          tierReason: s.tierReason,
          title: s.title,
          url: s.url,
          content: s.content,
        });
        evidenceChunks.push(...chunks);

        if (chunks.length === 0) {
          // 罕见边界情况：过滤/清洗后内容为空。仍占住序号，避免 citation 断号。
          return `[${globalIndex}-01 · ${s.tier}级 · ${s.tierReason}]\n标题: ${s.title}\nURL: ${s.url}\n证据: （该资料无可用文本）`;
        }

        return chunks.map((c) => formatEvidenceBlock(c, dateInfo)).join('\n\n');
      })
      .join('\n\n');

    return `## 子问题: ${r.subQuestion.question}
${sourcesText || '（未搜索到相关资料）'}`;
  });

  return { text: sections.join('\n\n---\n\n'), flatSources, evidenceChunks };
}

// 统计各等级数量，前端用来显示分布
export function countByTier(results: SubQuestionResult[]): Record<Tier, number> {
  const counts: Record<Tier, number> = { A: 0, B: 0, C: 0, D: 0 };
  for (const r of results) {
    for (const s of r.sources) counts[s.tier]++;
  }
  return counts;
}
