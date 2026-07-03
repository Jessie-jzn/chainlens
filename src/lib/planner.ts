import { tavilySearch, type SearchResult, type SearchOptions, type TimeRange } from './search';
import { cacheKey, searchCache } from './cache';

export async function cachedTavilySearch(
  query: string,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const {
    maxResults = 8,
    timeRange = 'year',
    includeRawContent = false,
    searchDepth = 'basic',
  } = options;
  const key = cacheKey(
    'search',
    query,
    timeRange,
    String(maxResults),
    searchDepth,
    String(includeRawContent),
  );
  const hit = searchCache.get(key);
  if (hit) return hit.map((r) => ({ ...r }));

  const results = await tavilySearch(query, options);
  searchCache.set(key, results);
  return results;
}
import { gradeSources, type GradedSource, type Tier } from './grader';
import { inferDate, type DateInfo } from './date-infer';
import { filterGarbage } from './garbage-detect';
import {
  curateOfficialContentWindows,
  formatCuratedWindowsText,
  EARNINGS_CURATE_OPTIONS,
  isLikelyEarningsRelease,
  scoreFinancialWindow,
  hasEarningsReleaseMetrics,
  isLikelyBalanceSheetWindow,
} from './official-content';
import {
  splitEvidenceChunks,
  splitEvidenceChunksFromSegments,
  splitSegmentsAsSingleChunks,
  MAX_TOTAL_EVIDENCE_CHUNKS,
  OFFICIAL_RAW_CHUNK_OPTIONS,
  EARNINGS_SECTION_CHUNK_OPTIONS,
  type EvidenceChunk,
} from './evidence';
import {
  assessEarningsEvidenceCoverage,
  formatEarningsCoverageWarning,
  isHighValueEarningsChunk,
} from './earnings-coverage';
import type { SubQuestion } from './skills/types';

// 每个子问题的"官方优先"补充检索：命中数少但要抓全文（更贵），单独设更小的 maxResults。
const OFFICIAL_MAX_RESULTS = 5;
// 合并"官方优先"结果 + 常规检索结果后，单个子问题最多保留的 source 数量。
// 从原来单一常规检索的 8 条略调到 10 条，给官方来源留出名额，同时不让单个子问题的
// 分级/切块成本线性失控。
const MERGED_MAX_SOURCES = 10;
const DEFAULT_SECTION_EVIDENCE_BUDGET = 4;
const TIER_RANK: Record<Tier, number> = { A: 0, B: 1, C: 2, D: 3 };
const TIME_RANGE_DAYS: Record<Exclude<TimeRange, 'all'>, number> = {
  day: 1,
  week: 7,
  month: 31,
  '3months': 93,
  '6months': 186,
  year: 366,
};
const ENGLISH_MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

// 官方结果优先去重合并：URL 重复时保留官方版本（带 rawContent，内容更全）。
export function mergeOfficialFirst(
  official: SearchResult[],
  general: SearchResult[],
): SearchResult[] {
  const seen = new Set<string>();
  const merged: SearchResult[] = [];
  for (const r of [...official, ...general]) {
    if (seen.has(r.url)) continue;
    seen.add(r.url);
    merged.push(r);
  }
  return merged.slice(0, MERGED_MAX_SOURCES);
}

function parseDateScore(date: string): number {
  const match = /^(20\d{2})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/.exec(date);
  if (!match) return 0;
  const year = parseInt(match[1], 10);
  const month = match[2] ? parseInt(match[2], 10) : 1;
  const day = match[3] ? parseInt(match[3], 10) : 1;
  return year * 10000 + month * 100 + day;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dateCandidateTimestamp(year: number, month = 12, day?: number): number {
  const safeMonth = Math.min(Math.max(month, 1), 12);
  const safeDay = day ?? lastDayOfMonth(year, safeMonth);
  return Date.UTC(year, safeMonth - 1, safeDay);
}

function collectDateCandidateTimestamps(
  text: string,
  currentYear: number,
  includeYearOnly = true,
  maxYear = currentYear,
): number[] {
  const exactTimestamps: number[] = [];
  const monthTimestamps: number[] = [];
  const yearTimestamps: number[] = [];
  const add = (year: number, month?: number, day?: number) => {
    if (year < 2020 || year > maxYear) return;
    if (month !== undefined && (month < 1 || month > 12)) return;
    if (day !== undefined && (day < 1 || day > 31)) return;
    const timestamp = dateCandidateTimestamp(year, month ?? 12, day);
    if (day !== undefined && month !== undefined) exactTimestamps.push(timestamp);
    else if (month !== undefined) monthTimestamps.push(timestamp);
    else yearTimestamps.push(timestamp);
  };

  const fullDateRegex =
    /(^|[^0-9])(20\d{2})(?:\s*年\s*|[-_/.])(0?[1-9]|1[0-2])(?:\s*月\s*|[-_/.])(0?[1-9]|[12]\d|3[01])(?:\s*日)?(?=$|[^0-9])/g;
  let match: RegExpExecArray | null;
  while ((match = fullDateRegex.exec(text)) !== null) {
    add(parseInt(match[2], 10), parseInt(match[3], 10), parseInt(match[4], 10));
  }

  const compactDateRegex = /(^|[^0-9])(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?=$|[^0-9])/g;
  while ((match = compactDateRegex.exec(text)) !== null) {
    add(parseInt(match[2], 10), parseInt(match[3], 10), parseInt(match[4], 10));
  }

  const englishDateRegex =
    /(^|[^a-z])((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t)?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?))\.?\s+([0-3]?\d),?\s+(20\d{2})(?=$|[^0-9])/gi;
  while ((match = englishDateRegex.exec(text)) !== null) {
    add(
      parseInt(match[4], 10),
      ENGLISH_MONTHS[match[2].toLowerCase()],
      parseInt(match[3], 10),
    );
  }

  if (exactTimestamps.length > 0) return exactTimestamps;

  const yearMonthRegex = /(^|[^0-9])(20\d{2})(?:\s*年\s*|[-_/.])(0?[1-9]|1[0-2])(?:\s*月)?(?=$|[^0-9])/g;
  while ((match = yearMonthRegex.exec(text)) !== null) {
    add(parseInt(match[2], 10), parseInt(match[3], 10));
  }

  if (monthTimestamps.length > 0) return monthTimestamps;

  if (includeYearOnly) {
    const yearRegex = /(^|[^0-9])(20\d{2})(?=$|[^0-9])/g;
    while ((match = yearRegex.exec(text)) !== null) {
      add(parseInt(match[2], 10));
    }
  }

  return yearTimestamps;
}

function sourceDateTimestamp(result: SearchResult, now = new Date()): number | undefined {
  const currentYear = now.getUTCFullYear();

  if (result.publishedDate) {
    const metadataDates = collectDateCandidateTimestamps(
      result.publishedDate,
      currentYear,
      true,
      currentYear + 1,
    );
    if (metadataDates.length > 0) return Math.max(...metadataDates);
  }

  const titlePreciseDates = collectDateCandidateTimestamps(
    result.title,
    currentYear,
    false,
    currentYear + 1,
  );
  if (titlePreciseDates.length > 0) return Math.max(...titlePreciseDates);

  const urlPreciseDates = collectDateCandidateTimestamps(
    result.url,
    currentYear,
    false,
    currentYear + 1,
  );
  if (urlPreciseDates.length > 0) return Math.max(...urlPreciseDates);

  // 只扫摘要的前部作为最后兜底；正文里的远期预测不应把旧资料误判成新资料。
  const contentPreview = result.content.slice(0, 1200);
  const contentPreciseDates = collectDateCandidateTimestamps(
    contentPreview,
    currentYear,
    false,
    currentYear + 1,
  );
  if (contentPreciseDates.length > 0) return Math.max(...contentPreciseDates);

  const titleDates = collectDateCandidateTimestamps(result.title, currentYear);
  if (titleDates.length > 0) return Math.max(...titleDates);

  const urlDates = collectDateCandidateTimestamps(result.url, currentYear);
  if (urlDates.length > 0) return Math.max(...urlDates);

  const contentDates = collectDateCandidateTimestamps(contentPreview, currentYear);
  if (contentDates.length > 0) return Math.max(...contentDates);

  return undefined;
}

export function filterFreshResultsForTimeRange(
  results: SearchResult[],
  range: TimeRange,
  now = new Date(),
): SearchResult[] {
  if (range === 'all') return results;

  const maxAgeDays = TIME_RANGE_DAYS[range];
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - maxAgeDays);
  const cutoffTime = Date.UTC(
    cutoff.getUTCFullYear(),
    cutoff.getUTCMonth(),
    cutoff.getUTCDate(),
  );
  const futureCutoff = new Date(now);
  futureCutoff.setUTCDate(futureCutoff.getUTCDate() + 45);
  const futureCutoffTime = Date.UTC(
    futureCutoff.getUTCFullYear(),
    futureCutoff.getUTCMonth(),
    futureCutoff.getUTCDate(),
  );

  return results.filter((result) => {
    const timestamp = sourceDateTimestamp(result, now);
    // 搜索结果没有任何可识别发布日期时先保留，避免误杀无日期的公司 IR 页面；
    // 只要识别出明确旧日期或明显未来日期，就按 timeRange 硬过滤。
    return timestamp === undefined || (timestamp >= cutoffTime && timestamp <= futureCutoffTime);
  });
}

function extractFiscalQuarterScore(text: string): number {
  const lower = text.toLowerCase();

  const fqDash = /\bfq([1-4])-(\d{2})\b/i.exec(lower);
  if (fqDash) {
    return (2000 + parseInt(fqDash[2], 10)) * 10 + parseInt(fqDash[1], 10);
  }

  const yearMatch = /(?:fiscal|fy)\s*(20\d{2}|\d{2})/.exec(lower) ?? /(20\d{2})/.exec(lower);
  if (!yearMatch) return 0;

  const rawYear = parseInt(yearMatch[1], 10);
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;
  let quarter = 0;
  if (/\bfq4\b|\bq4\b|fourth quarter|第四财季|第四季度|第4季度/.test(lower)) quarter = 4;
  else if (/\bfq3\b|\bq3\b|third quarter|第三财季|第三季度|第3季度/.test(lower)) quarter = 3;
  else if (/\bfq2\b|\bq2\b|second quarter|第二财季|第二季度|第2季度/.test(lower)) quarter = 2;
  else if (/\bfq1\b|\bq1\b|first quarter|第一财季|第一季度|第1季度/.test(lower)) quarter = 1;

  return quarter > 0 ? year * 10 + quarter : year * 10;
}

export function fiscalQuarterScoreFromMetadata(source: SearchResult): number {
  const titleScore = extractFiscalQuarterScore(source.title);
  if (titleScore % 10 > 0) return titleScore;

  const urlScore = extractFiscalQuarterScore(source.url);
  if (urlScore % 10 > 0) return urlScore;

  const intro = `${source.rawContent ?? source.content}`.slice(0, 400);
  return extractFiscalQuarterScore(intro);
}

export function fiscalQuarterScoreForSource(source: SearchResult): number {
  return fiscalQuarterScoreFromMetadata(source);
}

export function detectLatestFiscalQuarterLabel(
  sources: Array<{ title: string; url: string; content?: string; rawContent?: string }>,
): string | null {
  let best = 0;
  for (const s of sources) {
    best = Math.max(
      best,
      fiscalQuarterScoreFromMetadata({
        title: s.title,
        url: s.url,
        content: s.content ?? '',
        rawContent: s.rawContent,
        score: 0,
      }),
    );
  }
  if (best % 10 === 0) return null;
  const year = Math.floor(best / 10);
  const quarter = best % 10;
  return `FQ${quarter}-${String(year).slice(-2)}`;
}

export function filterToLatestFiscalQuarter(sources: SearchResult[]): SearchResult[] {
  if (sources.length <= 1) return sources;

  const scores = sources.map((s) => fiscalQuarterScoreFromMetadata(s));
  const quarterScores = scores.filter((s) => s % 10 > 0);
  if (quarterScores.length === 0) return sources;

  const maxScore = Math.max(...quarterScores);
  const latest = sources.filter((_, i) => scores[i] === maxScore);
  return latest.length > 0 ? latest : sources;
}

function resultFreshnessScore(result: SearchResult): number {
  const fiscalScore = fiscalQuarterScoreForSource(result);
  const dateScore = result.publishedDate
    ? parseDateScore(result.publishedDate)
    : parseDateScore(inferDate(result.title).date);

  return fiscalScore * 1_000_000 + dateScore;
}

function sortOfficialForSubQuestion(sq: SubQuestion, sources: SearchResult[]): SearchResult[] {
  if (sq.id !== 'latest-earnings') return sources;
  return rankEarningsSources([...sources].sort((a, b) => resultFreshnessScore(b) - resultFreshnessScore(a)));
}

// 业绩子问题：IR/SEC 一手来源优先，slide 聚合页降权
export function rankEarningsSources(sources: SearchResult[]): SearchResult[] {
  const scoreSource = (r: SearchResult): number => {
    const blob = `${r.rawContent ?? ''}\n${r.content}`;
    let score = scoreFinancialWindow(blob);
    const meta = `${r.url} ${r.title}`.toLowerCase();

    if (hasEarningsReleaseMetrics(blob)) score += 250;
    if (/investors\.[a-z0-9.-]+\/(?:news-release|static-files)/.test(meta)) score += 80;
    else if (/sec\.gov\/archives\/edgar/.test(meta)) score += 60;
    else if (/investors\.|news-release|static-files/.test(meta)) score += 30;
    else if (/sec\.gov|8-k/.test(meta)) score += 10;

    if (/stocktitan|marketbeat|investing\.com|moomoo|public\.com|linkedin\.com\/pulse/.test(meta)) {
      score -= 70;
    }
    if (/10-k|10-q|annual report|form 10|full-year results/i.test(meta)) score -= 120;
    if (/balance sheet|consolidated balance|stockholders'? equity/i.test(blob) && !hasEarningsReleaseMetrics(blob)) {
      score -= 90;
    }
    if ((r.rawContent?.length ?? 0) > 8000) score += 15;
    return score;
  };

  return [...sources].sort((a, b) => scoreSource(b) - scoreSource(a));
}

function prioritizeEarningsReleaseSources(sources: SearchResult[]): SearchResult[] {
  const ranked = rankEarningsSources(sources);
  const withMetrics = ranked.filter((s) =>
    hasEarningsReleaseMetrics(`${s.rawContent ?? ''}\n${s.content}`),
  );
  if (withMetrics.length > 0) {
    const irPreferred = withMetrics.filter((s) =>
      /investors\.[a-z0-9.-]+\/(?:news-release|static-files)|sec\.gov\/archives\/edgar/i.test(s.url),
    );
    const pool = irPreferred.length > 0 ? irPreferred : withMetrics;
    return rankEarningsSources(pool).slice(0, MERGED_MAX_SOURCES);
  }
  return ranked.filter((s) => isLikelyEarningsRelease(s.title)).slice(0, MERGED_MAX_SOURCES);
}

async function supplementLatestEarningsSources(
  sq: SubQuestion,
  sources: SearchResult[],
): Promise<SearchResult[]> {
  const hasMetrics = sources.some((s) =>
    hasEarningsReleaseMetrics(`${s.rawContent ?? ''}\n${s.content}`),
  );
  if (hasMetrics) return sources;

  const retryQueries = [
    sq.officialSearchQuery,
    `${sq.searchQuery} site:investors OR site:sec.gov earnings release "Business Outlook" "GAAP net income"`,
    `${sq.searchQuery} investor relations news release fiscal quarter results GAAP non-GAAP EPS`,
  ].filter(Boolean) as string[];

  const seen = new Set(sources.map((s) => s.url));
  const supplemental: SearchResult[] = [];

  for (const query of retryQueries) {
    if (supplemental.some((s) => hasEarningsReleaseMetrics(`${s.rawContent ?? ''}\n${s.content}`))) {
      break;
    }
    try {
      const retry = filterFreshResultsForTimeRange(
        await cachedTavilySearch(query, {
          maxResults: 6,
          searchDepth: 'advanced',
          timeRange: sq.officialTimeRange ?? sq.timeRange ?? 'year',
          includeRawContent: true,
        }),
        sq.officialTimeRange ?? sq.timeRange ?? 'year',
      );
      for (const r of retry) {
        if (seen.has(r.url)) continue;
        seen.add(r.url);
        supplemental.push(r);
      }
    } catch {
      // 补搜失败不阻断主流程
    }
  }

  if (supplemental.length === 0) return sources;
  return mergeOfficialFirst(supplemental, sources);
}

function filterToLatestFiscalQuarterSafe(sources: SearchResult[]): SearchResult[] {
  const filtered = filterToLatestFiscalQuarter(sources);
  return filtered.length > 0 ? filtered : sources;
}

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
        const generalRange = sq.timeRange ?? 'year';
        const general = filterFreshResultsForTimeRange(await cachedTavilySearch(sq.searchQuery, {
          maxResults: 8,
          timeRange: generalRange,
        }), generalRange);

        // "官方优先"补充检索：抓全文，覆盖 SEC/交易所/公司官方披露这类一手资料。
        // 单独 try/catch，官方检索失败不应该拖垮整个子问题（退化为只有常规检索结果）。
        let official: SearchResult[] = [];
        if (sq.officialSearchQuery) {
          try {
            const officialRange = sq.officialTimeRange ?? sq.timeRange ?? 'year';
            official = filterFreshResultsForTimeRange(await cachedTavilySearch(sq.officialSearchQuery, {
              maxResults: sq.officialMaxResults ?? OFFICIAL_MAX_RESULTS,
              searchDepth: 'advanced',
              timeRange: officialRange,
              includeRawContent: true,
            }), officialRange);
          } catch {
            official = [];
          }
        }

        const mergedRaw = mergeOfficialFirst(
          sortOfficialForSubQuestion(sq, official),
          sq.id === 'latest-earnings' ? rankEarningsSources(general) : general,
        );
        const supplemented =
          sq.id === 'latest-earnings'
            ? await supplementLatestEarningsSources(sq, mergedRaw)
            : mergedRaw;
        const mergedBase =
          sq.id === 'latest-earnings'
            ? filterToLatestFiscalQuarterSafe(prioritizeEarningsReleaseSources(supplemented))
            : supplemented;

        const merged = mergedBase.map((r) => {
          if (!r.rawContent) return r;
          const earningsLike =
            sq.id === 'latest-earnings' ||
            sq.id === 'hbm-ai-storage' ||
            isLikelyEarningsRelease(r.title, sq.focusKeywords);
          const officialWindows = curateOfficialContentWindows(
            r.rawContent,
            sq.focusKeywords,
            r.content,
            earningsLike ? EARNINGS_CURATE_OPTIONS : undefined,
            sq.id === 'latest-earnings' || earningsLike,
          );
          // 全文体量很大，整理成聚焦文本后就不再需要，清掉避免占内存 / 塞进 SSE
          const curatedContent = formatCuratedWindowsText(officialWindows);
          return {
            title: r.title,
            url: r.url,
            content: curatedContent,
            officialRaw: true,
            officialWindows,
            rawContent: r.rawContent,
            publishedDate: r.publishedDate,
            score: r.score,
          };
        });

        completed++;
        onProgress?.(completed, total, sq.id);
        return { subQuestion: sq, rawSources: merged };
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

// 跨子问题按 URL 去重：同一份 10-K 只保留一条，合并各子问题的 focusKeywords 后重新整理窗口。
export function dedupeSourcesByUrl(results: SubQuestionResult[]): SubQuestionResult[] {
  const urlMap = new Map<
    string,
    {
      source: GradedSource;
      keywords: Set<string>;
    }
  >();

  for (const r of results) {
    for (const s of r.sources) {
      const existing = urlMap.get(s.url);
      if (!existing) {
        urlMap.set(s.url, {
          source: { ...s },
          keywords: new Set(r.subQuestion.focusKeywords),
        });
        continue;
      }
      for (const kw of r.subQuestion.focusKeywords) {
        existing.keywords.add(kw);
      }
      if (s.rawContent && !existing.source.rawContent) {
        existing.source = { ...existing.source, ...s, rawContent: s.rawContent };
      }
    }
  }

  for (const [, info] of urlMap) {
    const s = info.source;
    if (s.rawContent && s.officialRaw) {
      const keywords = [...info.keywords];
      const earningsLike = isLikelyEarningsRelease(s.title, keywords);
      const officialWindows = curateOfficialContentWindows(
        s.rawContent,
        keywords,
        s.content,
        earningsLike ? EARNINGS_CURATE_OPTIONS : undefined,
        earningsLike,
      );
      const { rawContent: _raw, ...rest } = s;
      info.source = {
        ...rest,
        officialWindows,
        content: formatCuratedWindowsText(officialWindows),
      };
    } else if (s.rawContent) {
      const { rawContent: _raw, ...rest } = s;
      info.source = rest;
    }
  }

  const canonicalByUrl = new Map<string, GradedSource>();
  for (const [url, info] of urlMap) {
    canonicalByUrl.set(url, info.source);
  }

  return results.map((r) => ({
    ...r,
    sources: r.sources.map((s) => canonicalByUrl.get(s.url)!),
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

// 单个 evidence chunk 在 prompt 里的展示块：[3-01·B] + 标题/日期/URL/证据文本
// 首行使用与报告 citation 相同的 [N-CC·T] 格式，避免模型复制成 [N-CC·A级] 导致前端无法解析。
function formatEvidenceBlock(chunk: EvidenceChunk, dateInfo: DateInfo): string {
  const date = dateInfo.source !== 'unknown' ? dateInfo.date : undefined;
  const dateLine = date ? `日期: ${date}\n` : '';
  return `[${chunk.evidenceId}·${chunk.tier}] ${chunk.tierReason}
标题: ${chunk.title}
URL: ${chunk.url}
${dateLine}证据: ${chunk.text}`;
}

type SourceChunkEntry = {
  globalIndex: number;
  tier: Tier;
  tierReason: string;
  title: string;
  url: string;
  dateInfo: DateInfo;
  content: string;
  rawContent?: string;
  chunks: EvidenceChunk[];
};

type SectionChunkEntry = {
  subQuestion: SubQuestion;
  sourceEntries: SourceChunkEntry[];
};

function chunkGradedSource(source: GradedSource, sourceIndex: number): EvidenceChunk[] {
  const earningsLike = isLikelyEarningsRelease(source.title);
  const hasEarningsWindows =
    source.officialWindows?.some((w) => scoreFinancialWindow(w.text) >= 4) ?? false;

  if (source.officialRaw && source.officialWindows && source.officialWindows.length > 0) {
    const segments = source.officialWindows
      .map((w) => w.text)
      .filter(Boolean)
      .filter((text) => !isLikelyBalanceSheetWindow(text));

    if ((earningsLike || hasEarningsWindows) && segments.length > 0) {
      return splitSegmentsAsSingleChunks(
        {
          sourceIndex,
          tier: source.tier,
          tierReason: source.tierReason,
          title: source.title,
          url: source.url,
          content: source.content,
        },
        segments,
        EARNINGS_SECTION_CHUNK_OPTIONS,
      );
    }

    const keywordSegments = source.officialWindows
      .filter((w) => !w.isIntro)
      .map((w) => w.text)
      .filter(Boolean)
      .filter((text) => !isLikelyBalanceSheetWindow(text));
    const fallbackSegments =
      keywordSegments.length > 0
        ? keywordSegments
        : source.officialWindows.map((w) => w.text).filter((text) => !isLikelyBalanceSheetWindow(text));

    return splitEvidenceChunksFromSegments(
      {
        sourceIndex,
        tier: source.tier,
        tierReason: source.tierReason,
        title: source.title,
        url: source.url,
        content: source.content,
      },
      fallbackSegments,
      OFFICIAL_RAW_CHUNK_OPTIONS,
    );
  }

  return splitEvidenceChunks({
    sourceIndex,
    tier: source.tier,
    tierReason: source.tierReason,
    title: source.title,
    url: source.url,
    content: source.content,
  });
}

function dedupeChunksByEvidenceId(chunks: EvidenceChunk[]): EvidenceChunk[] {
  const seen = new Set<string>();
  return chunks.filter((chunk) => {
    if (seen.has(chunk.evidenceId)) return false;
    seen.add(chunk.evidenceId);
    return true;
  });
}

function capEvidenceChunksBySectionBudget(
  sectionEntries: SectionChunkEntry[],
  maxTotal: number = MAX_TOTAL_EVIDENCE_CHUNKS,
): EvidenceChunk[] {
  const allChunks = dedupeChunksByEvidenceId(
    sectionEntries.flatMap((sec) => sec.sourceEntries.flatMap((se) => se.chunks)),
  );
  if (allChunks.length <= maxTotal) return allChunks;

  const keepIds = new Set<string>();

  // latest-earnings：优先保留 consolidated 利润表/Outlook 块，避免被 10-K 资产负债表挤掉
  const latestEarningsSec = sectionEntries.find((sec) => sec.subQuestion.id === 'latest-earnings');
  if (latestEarningsSec) {
    for (const se of latestEarningsSec.sourceEntries) {
      for (const chunk of se.chunks) {
        if (isHighValueEarningsChunk(chunk)) keepIds.add(chunk.evidenceId);
      }
    }
  }

  const sectionsByPriority = sectionEntries
    .map((sec, seq) => ({
      sec,
      seq,
      budget: sec.subQuestion.evidenceBudget ?? DEFAULT_SECTION_EVIDENCE_BUDGET,
    }))
    .sort((a, b) => {
      const budgetDiff = b.budget - a.budget;
      return budgetDiff !== 0 ? budgetDiff : a.seq - b.seq;
    });

  for (const { sec, budget } of sectionsByPriority) {
    if (keepIds.size >= maxTotal) break;

    const sectionChunks = sec.sourceEntries.flatMap((se) => se.chunks);
    for (const chunk of sectionChunks.slice(0, budget)) {
      if (keepIds.size >= maxTotal) break;
      keepIds.add(chunk.evidenceId);
    }
  }

  if (keepIds.size < maxTotal) {
    const remaining = allChunks
      .map((chunk, seq) => ({ chunk, seq }))
      .filter(({ chunk }) => !keepIds.has(chunk.evidenceId))
      .sort((a, b) => {
        const tierDiff = TIER_RANK[a.chunk.tier] - TIER_RANK[b.chunk.tier];
        return tierDiff !== 0 ? tierDiff : a.seq - b.seq;
      });

    for (const { chunk } of remaining) {
      if (keepIds.size >= maxTotal) break;
      keepIds.add(chunk.evidenceId);
    }
  }

  return allChunks.filter((chunk) => keepIds.has(chunk.evidenceId));
}

// 格式化资料给 LLM。资料先切成 evidence chunk 再入 prompt，让 LLM 引用到「第几份资料的第几段」
// 而不是只能引用到「第几份资料」。每条 source 默认最多 2 个 chunk 控制单条体量，
// 再叠加一个按子问题保底的全局总量上限，防止资料条数变多时 prompt 线性膨胀。
export function formatEvidenceForPrompt(results: SubQuestionResult[]): {
  text: string;
  flatSources: FlatSource[];
  evidenceChunks: EvidenceChunk[];
} {
  let globalIndex = 0;
  const flatSources: FlatSource[] = [];
  const urlToEntry = new Map<string, SourceChunkEntry>();

  const getOrCreateEntry = (
    source: GradedSource,
    subQuestionId: string,
  ): SourceChunkEntry => {
    const existing = urlToEntry.get(source.url);
    if (existing) return existing;

    globalIndex++;
    const dateInfo = inferDate(`${source.title} ${source.content}`, source.publishedDate);
    flatSources.push({
      ...source,
      globalIndex,
      subQuestionId,
      dateInfo,
    });

    const entry: SourceChunkEntry = {
      globalIndex,
      tier: source.tier,
      tierReason: source.tierReason,
      title: source.title,
      url: source.url,
      dateInfo,
      content: source.content,
      rawContent: source.rawContent,
      chunks: chunkGradedSource(source, globalIndex),
    };
    urlToEntry.set(source.url, entry);
    return entry;
  };

  // 第一遍：按 URL 去重切块，再等全局裁剪完才知道哪些 chunk 真正进 prompt。
  const sectionEntries = results.map((r) => {
    const sourceEntries: SourceChunkEntry[] = r.sources.map((s) =>
      getOrCreateEntry(s, r.subQuestion.id),
    );

    return { subQuestion: r.subQuestion, sourceEntries };
  });

  const evidenceChunks = capEvidenceChunksBySectionBudget(sectionEntries);
  const keptIds = new Set(evidenceChunks.map((c) => c.evidenceId));

  const latestEarningsSec = sectionEntries.find((sec) => sec.subQuestion.id === 'latest-earnings');
  const latestEarningsKept = latestEarningsSec
    ? evidenceChunks.filter((c) =>
        latestEarningsSec.sourceEntries.some((se) =>
          se.chunks.some((sc) => sc.evidenceId === c.evidenceId),
        ),
      )
    : [];
  const coverageReport = assessEarningsEvidenceCoverage(latestEarningsKept);
  const coverageWarning = formatEarningsCoverageWarning(coverageReport);

  const sections = sectionEntries.map((sec) => {
    const sourcesText = sec.sourceEntries
      .map((se) => {
        if (se.chunks.length === 0) {
          return `[${se.globalIndex}-01 · ${se.tier}级 · ${se.tierReason}]\n标题: ${se.title}\nURL: ${se.url}\n证据: （该资料无可用文本）`;
        }

        const keptChunks = se.chunks.filter((c) => keptIds.has(c.evidenceId));
        if (keptChunks.length === 0) return null;

        return keptChunks.map((c) => formatEvidenceBlock(c, se.dateInfo)).join('\n\n');
      })
      .filter(Boolean)
      .join('\n\n');

    let prefix = '';
    if (sec.subQuestion.id === 'latest-earnings') {
      const latestFq = detectLatestFiscalQuarterLabel(
        sec.sourceEntries.map((se) => ({
          title: se.title,
          url: se.url,
          content: se.content,
          rawContent: se.rawContent,
        })),
      );
      if (latestFq) {
        prefix =
          `【最新财季锁定】资料中可识别的最高财季为 **${latestFq}**。第七节「最新财报」必须写 ${latestFq}；` +
          `更低财季(如 FQ2-26)仅可用于环比/同比对比，**禁止**标为「最新财报」、**禁止**写「等待发布 ${latestFq}」。\n\n`;
      }
      if (coverageWarning) {
        prefix += `${coverageWarning}\n\n`;
      }
    }

    return `## 子问题: ${sec.subQuestion.question}
${prefix}${sourcesText || '（未搜索到相关资料）'}`;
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
