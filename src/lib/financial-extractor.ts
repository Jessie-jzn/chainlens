// LLM 结构化抽取 + 字面回验。
// LLM 只负责"理解表述并定位数字"，可信度由确定性回验保证：
// quote 必须逐字出现在原 chunk 文本中，数字必须出现在 quote 里，单位词不得与声称的 scale 矛盾。
// 回验不通过的候选一律丢弃；LLM 批次失败的 chunk 回退到正则抽取。

import { completeLLM, resolveGraderProvider, type LLMMessage } from './llm';
import {
  assembleLedger,
  buildFinancialFactLedger,
  collectMarketFacts,
  extractRegexFactsForChunk,
  formatMoneyAuto,
  hasAnnualContext,
  inferPeriodAt,
  inferPeriodEndDate,
  isLedgerEligibleChunk,
  normalizeText,
} from './financial-ledger';
import type { FinancialFact, FinancialFactLedger, FinancialMetric } from './financial-ledger';
import { isNumberDenseChunk } from './evidence';
import type { EvidenceChunk } from './evidence';
import type { DateInfo } from './date-infer';

export type CompleteFn = (
  messages: LLMMessage[],
  options: { temperature?: number; responseFormat?: 'json' },
) => Promise<string>;

export type LLMExtractionResult = {
  facts: FinancialFact[];
  // 成功送审并解析的 chunk（即使抽到 0 条也算处理过，不再回退正则）
  processedChunkIds: Set<string>;
  rejectedCount: number;
  batchErrors: number;
};

const VALID_METRICS = new Set<string>([
  'revenue',
  'gaap_net_income',
  'gaap_eps',
  'non_gaap_net_income',
  'non_gaap_eps',
  'gross_margin',
  'operating_cash_flow',
  'free_cash_flow',
  'capital_expenditures',
  'guidance_revenue',
  'guidance_eps',
  'guidance_margin',
  'segment_revenue',
  'segment_gross_margin',
  'segment_operating_margin',
]);

const VALID_SCALES = new Set(['billion', 'million', 'trillion', 'percent', 'per-share']);

// metric 与 scale 必须匹配：毛利率只能是百分比（防止把毛利润金额抽成 gross_margin），
// EPS 只能是每股值，其余金额指标只能是钱。
const MARGIN_METRICS = new Set(['gross_margin', 'guidance_margin', 'segment_gross_margin', 'segment_operating_margin']);
const EPS_METRICS = new Set(['gaap_eps', 'non_gaap_eps', 'guidance_eps']);
const MONEY_SCALES = new Set(['billion', 'million', 'trillion']);

function scaleMatchesMetric(metric: string, scale: string): boolean {
  if (MARGIN_METRICS.has(metric)) return scale === 'percent';
  if (EPS_METRICS.has(metric)) return scale === 'per-share';
  return MONEY_SCALES.has(scale);
}

const VALID_BASIS = new Set([
  'GAAP',
  'Non-GAAP',
  'Consolidated',
  'Segment',
  'Guidance',
  'GAAP Guidance',
  'Non-GAAP Guidance',
]);

// 批次调大以摊薄每批的固定开销（分批越多，system prompt 规则重复越多）。
// 大批次输出稳定性由「最新财季核心指标定向补抽」兜底。
const BATCH_CHAR_LIMIT = 8500;
const MAX_CANDIDATES_PER_BATCH = 80;

type RawCandidate = {
  evidence_id?: unknown;
  metric?: unknown;
  period?: unknown;
  basis?: unknown;
  segment?: unknown;
  value_text?: unknown;
  scale?: unknown;
  quote?: unknown;
};

function batchChunks(chunks: EvidenceChunk[]): EvidenceChunk[][] {
  const batches: EvidenceChunk[][] = [];
  let current: EvidenceChunk[] = [];
  let size = 0;
  for (const chunk of chunks) {
    const length = chunk.text.length + 120;
    if (current.length > 0 && size + length > BATCH_CHAR_LIMIT) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(chunk);
    size += length;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

// 抽取规则放进 system prompt：规则块在所有批次间字节一致，命中 provider 的上下文缓存，
// 且每批的 user 消息只剩证据块，大幅减少重复。
const SYSTEM_PROMPT = `你是严格的财务数据抽取器。从用户给的官方证据块中抽取目标公司的财务事实。只输出合法 JSON 对象。

硬规则：
- 只抽取原文明确写出的数字；禁止推算、禁止换算单位、禁止合并多个数字；抽不到就返回 {"facts":[]}
- quote：包含该数字的原文片段，必须逐字复制、不得改动；尽量短（含数字的最小完整片段，一般不超过 160 字符）
- value_text：数字在原文中的写法（如 "41.456"、"84.6"、"1,885"），不含 $、% 和单位词
- metric 只能取：revenue | gaap_net_income | gaap_eps | non_gaap_net_income | non_gaap_eps | gross_margin | operating_cash_flow | free_cash_flow | capital_expenditures | guidance_revenue | guidance_eps | guidance_margin | segment_revenue | segment_gross_margin | segment_operating_margin
- scale 只能取：billion | million | trillion | percent | per-share
- metric 与 scale 必须匹配：*_margin / gross_margin 只能是 percent（毛利润金额不要抽）；*_eps 只能是 per-share；其余金额指标只能是 billion/million/trillion
- 财务表格里 "Gross margin" 行的数值是毛利润金额，不要抽成 gross_margin；紧随其后 "Percent of revenue" 行的百分比才是毛利率，可抽为 gross_margin（scale=percent）
- period：财季写 FQ1-26 格式（"third quarter of fiscal 2026" = FQ3-26），完整财年写 FY25 格式，判断不了写 unknown
- basis 可选：GAAP | Non-GAAP | Consolidated | Segment | Guidance | GAAP Guidance | Non-GAAP Guidance
- Business Outlook / 指引数字用 guidance_* metric，period 写被指引的那个季度
- segment_* 必须带 segment 字段（官方分部名，如 "Cloud Memory Business Unit"）
- 上年同期/上季度的对比数字（"compared to..." / "versus..." 后面的数字）不要抽取
- 市值、股价、目标价、市盈率不要抽取

输出格式：
{"facts":[{"evidence_id":"1-01","metric":"revenue","period":"FQ3-26","basis":"Consolidated","value_text":"41.456","scale":"billion","quote":"Revenue of $41.456 billion for the third quarter of fiscal 2026."}]}`;

function buildUserPrompt(batch: EvidenceChunk[], normalizedById: Map<string, string>, focusNote?: string): string {
  const blocks = batch
    .map((chunk) => `[${chunk.evidenceId}] (标题: ${chunk.title})\n${normalizedById.get(chunk.evidenceId)}`)
    .join('\n\n');

  return `${focusNote ? `${focusNote}\n\n` : ''}证据块：\n\n${blocks}`;
}

function parseCandidates(raw: string): RawCandidate[] {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '');
  const parsed = JSON.parse(cleaned) as { facts?: unknown };
  return Array.isArray(parsed.facts) ? (parsed.facts as RawCandidate[]).slice(0, MAX_CANDIDATES_PER_BATCH) : [];
}

// 宽松归一：去掉表格/markdown 格式符（_ * |）和弯引号差异后再比对。
// 数字本身不受影响，只是容忍 "_Percent of revenue_ _84.6_ _%_" 这类格式噪声。
function relaxedText(text: string): string {
  return text
    .replace(/[_*|]/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

// 期间年份合理性：FQ/FY 的两位年份必须落在可信区间，否则视为未知走局部推断
function isCredibleperiodYear(period: string): boolean {
  const yy = /^F[QY](?:[1-4]-)?(\d{2})$/i.exec(period)?.[1];
  if (!yy) return false;
  const year = Number.parseInt(yy, 10);
  return year >= 15 && year <= 35;
}

// quote 声称的钱单位词与 scale 矛盾时拒绝（LLM 最常见的错误是 million/billion 搞混）
function scaleConflictsWithQuote(scale: string, quote: string): boolean {
  const moneyScales = ['billion', 'million', 'trillion'];
  if (!moneyScales.includes(scale)) return false;
  const claimed = new RegExp(`\\b${scale}\\b`, 'i');
  if (claimed.test(quote)) return false;
  return moneyScales.some((other) => other !== scale && new RegExp(`\\b${other}\\b`, 'i').test(quote));
}

function verifyAndConvert(
  candidate: RawCandidate,
  chunkById: Map<string, EvidenceChunk>,
  relaxedById: Map<string, string>,
  sourceDates: Map<number, DateInfo>,
): FinancialFact | null {
  const evidenceId = typeof candidate.evidence_id === 'string' ? candidate.evidence_id : '';
  const chunk = chunkById.get(evidenceId);
  if (!chunk) return null;

  const metric = typeof candidate.metric === 'string' ? candidate.metric : '';
  const scale = typeof candidate.scale === 'string' ? candidate.scale : '';
  const valueText = typeof candidate.value_text === 'string' ? candidate.value_text.trim() : '';
  const quote = typeof candidate.quote === 'string' ? relaxedText(candidate.quote) : '';
  if (!VALID_METRICS.has(metric) || !VALID_SCALES.has(scale)) return null;
  if (!scaleMatchesMetric(metric, scale)) return null;
  if (!/^\(?-?[\d,]+(?:\.\d+)?\)?$/.test(valueText)) return null;
  if (quote.length < 8) return null;

  // 字面回验第一关：quote 必须逐字出现在该 chunk 的原文（宽松归一：容忍表格/markdown 格式符）
  const relaxed = relaxedById.get(evidenceId) ?? '';
  const quoteIndex = relaxed.indexOf(quote);
  if (quoteIndex === -1) return null;

  // 第二关：数字必须出现在 quote 里（忽略千分位逗号）
  if (!quote.replace(/,/g, '').includes(valueText.replace(/[(),]/g, ''))) return null;

  // 第三关：单位词矛盾拒绝
  if (scaleConflictsWithQuote(scale, quote)) return null;

  const typedMetric = metric as FinancialMetric;
  const isGuidance = typedMetric.startsWith('guidance_');
  const isSegment = typedMetric.startsWith('segment_');

  const rawPeriod = typeof candidate.period === 'string' ? candidate.period.trim() : '';
  const periodFormatValid = /^FQ[1-4]-\d{2}$/i.test(rawPeriod) || /^FY\d{2}$/i.test(rawPeriod);
  const period =
    periodFormatValid && isCredibleperiodYear(rawPeriod)
      ? rawPeriod.toUpperCase()
      : inferPeriodAt(chunk, relaxed, quoteIndex);

  let value: string;
  let unit: string;
  if (scale === 'percent') {
    value = valueText;
    unit = '%';
  } else if (scale === 'per-share') {
    value = valueText.replace(/,/g, '');
    unit = 'USD/share';
  } else {
    value = formatMoneyAuto(valueText, scale, relaxed);
    unit = 'USD';
  }

  const rawBasis = typeof candidate.basis === 'string' ? candidate.basis : undefined;
  let basis = rawBasis && VALID_BASIS.has(rawBasis) ? (rawBasis as FinancialFact['basis']) : isSegment ? 'Segment' : undefined;
  // 营收没有 GAAP/Non-GAAP 之分（与 ledger warning 规则一致），统一归 Consolidated / Guidance
  if (typedMetric === 'revenue') basis = 'Consolidated';
  if (typedMetric === 'guidance_revenue') basis = 'Guidance';

  const sourceDate = sourceDates.get(chunk.sourceIndex);
  const segment = typeof candidate.segment === 'string' && candidate.segment.trim() ? candidate.segment.trim() : undefined;
  if (isSegment && !segment) return null;

  return {
    category: isGuidance
      ? 'guidance'
      : isSegment
        ? 'segment_revenue'
        : /^FQ/.test(period)
          ? 'quarterly_latest_earnings'
          : /^FY/.test(period) && hasAnnualContext(`${chunk.title} ${relaxed}`)
            ? 'annual_financials'
            : 'unclassified',
    period,
    metric: typedMetric,
    label: metricLabel(typedMetric, basis),
    basis,
    segment,
    value,
    unit,
    evidenceId: chunk.evidenceId,
    tier: chunk.tier,
    sourceTitle: chunk.title,
    periodEndDate: inferPeriodEndDate(`${chunk.title} ${chunk.text}`),
    sourceDate: sourceDate?.source !== 'unknown' ? sourceDate?.date : undefined,
    sourceDateKind: sourceDate?.source,
  };
}

function metricLabel(metric: FinancialMetric, basis?: FinancialFact['basis']): string {
  switch (metric) {
    case 'revenue':
      return 'Revenue / net sales';
    case 'gaap_net_income':
      return 'GAAP net income';
    case 'gaap_eps':
      return 'GAAP EPS';
    case 'non_gaap_net_income':
      return 'Non-GAAP net income';
    case 'non_gaap_eps':
      return 'Non-GAAP EPS';
    case 'gross_margin':
      return basis === 'Non-GAAP' ? 'Non-GAAP gross margin' : basis === 'GAAP' ? 'GAAP gross margin' : 'Gross margin';
    case 'operating_cash_flow':
      return 'Operating cash flow';
    case 'free_cash_flow':
      return 'Free cash flow';
    case 'capital_expenditures':
      return 'Capital expenditures';
    case 'guidance_revenue':
      return 'Guidance revenue';
    case 'guidance_eps':
      return 'Guidance EPS';
    case 'guidance_margin':
      return basis === 'Non-GAAP Guidance'
        ? 'Non-GAAP guidance margin'
        : basis === 'GAAP Guidance'
          ? 'GAAP guidance margin'
          : 'Guidance margin';
    case 'segment_revenue':
      return 'Segment revenue';
    case 'segment_gross_margin':
      return 'Segment gross margin';
    case 'segment_operating_margin':
      return 'Segment operating margin';
  }
}

const defaultComplete: CompleteFn = (messages, options) => completeLLM(messages, resolveGraderProvider(), options);

// 定向补抽：批量抽取有输出不稳定性（同一 chunk 单独跑能抽到、混批可能漏），
// 第一遍后检查最新财季核心指标缺口，只对含相关关键词的 chunk 聚焦重抽一次。
const CORE_COVERAGE_METRICS: Array<{ metric: FinancialMetric; keywords: RegExp; label: string }> = [
  { metric: 'revenue', keywords: /revenue|net sales/i, label: 'revenue' },
  { metric: 'gross_margin', keywords: /gross margin|percent of revenue|毛利率/i, label: 'gross margin (percent)' },
  { metric: 'gaap_net_income', keywords: /net income/i, label: 'GAAP net income' },
  { metric: 'gaap_eps', keywords: /per (?:diluted )?share|EPS/i, label: 'GAAP EPS' },
  { metric: 'operating_cash_flow', keywords: /operating activities|operating cash flow/i, label: 'operating cash flow' },
];

function quarterRank(period: string): number {
  const fq = /^FQ([1-4])-(\d{2})$/i.exec(period);
  return fq ? Number.parseInt(fq[2], 10) * 10 + Number.parseInt(fq[1], 10) : 0;
}

function latestQuarterIn(facts: FinancialFact[]): string | undefined {
  return facts
    .filter((f) => f.category === 'quarterly_latest_earnings' && quarterRank(f.period) > 0)
    .map((f) => f.period)
    .sort((a, b) => quarterRank(b) - quarterRank(a))[0];
}

async function retryMissingCoreMetrics(
  chunks: EvidenceChunk[],
  sourceDates: Map<number, DateInfo>,
  complete: CompleteFn,
  firstPass: LLMExtractionResult,
): Promise<FinancialFact[]> {
  const latest = latestQuarterIn(firstPass.facts);
  if (!latest) return [];

  const missing = CORE_COVERAGE_METRICS.filter(
    ({ metric }) => !firstPass.facts.some((f) => f.period === latest && f.metric === metric),
  );
  if (missing.length === 0) return [];

  const keywordUnion = new RegExp(missing.map((m) => m.keywords.source).join('|'), 'i');
  const retryChunks = chunks
    .filter((c) => firstPass.processedChunkIds.has(c.evidenceId) && keywordUnion.test(c.text))
    .slice(0, 6);
  if (retryChunks.length === 0) return [];

  const focusNote = `注意：本次为补抽，第一遍漏掉了最新财季（${latest}）的这些指标，请重点查找：${missing
    .map((m) => m.label)
    .join('、')}。其它指标不必重复输出。`;
  const retry = await extractFactsWithLLM(retryChunks, sourceDates, complete, { focusNote, allowSparse: true });
  return retry.facts.filter((f) => f.period === latest);
}

export async function extractFactsWithLLM(
  chunks: EvidenceChunk[],
  sourceDates: Map<number, DateInfo> = new Map(),
  complete: CompleteFn = defaultComplete,
  options: { focusNote?: string; allowSparse?: boolean } = {},
): Promise<LLMExtractionResult> {
  // 只把数字密集块送 LLM；稀疏叙述块几乎零产出，交给免费正则回退（省 token）。
  // 补抽（allowSparse）时放开，因为补抽是靠关键词定向选的，块数已经很少。
  const eligible = chunks.filter(
    (c) => isLedgerEligibleChunk(c) && (options.allowSparse || isNumberDenseChunk(c)),
  );
  const result: LLMExtractionResult = {
    facts: [],
    processedChunkIds: new Set<string>(),
    rejectedCount: 0,
    batchErrors: 0,
  };
  if (eligible.length === 0) return result;

  const chunkById = new Map(eligible.map((c) => [c.evidenceId, c]));
  const normalizedById = new Map(eligible.map((c) => [c.evidenceId, normalizeText(c.text)]));
  const relaxedById = new Map(eligible.map((c) => [c.evidenceId, relaxedText(normalizeText(c.text))]));
  const batches = batchChunks(eligible);

  await Promise.all(
    batches.map(async (batch) => {
      try {
        const raw = await complete(
          [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: buildUserPrompt(batch, normalizedById, options.focusNote) },
          ],
          { temperature: 0, responseFormat: 'json' },
        );
        const candidates = parseCandidates(raw);
        const batchIds = new Set(batch.map((c) => c.evidenceId));
        for (const candidate of candidates) {
          // 只接受本批次 chunk 的抽取结果，防止跨批串号
          if (typeof candidate.evidence_id !== 'string' || !batchIds.has(candidate.evidence_id)) {
            result.rejectedCount += 1;
            continue;
          }
          const fact = verifyAndConvert(candidate, chunkById, relaxedById, sourceDates);
          if (fact) {
            result.facts.push(fact);
          } else {
            result.rejectedCount += 1;
          }
        }
        for (const chunk of batch) result.processedChunkIds.add(chunk.evidenceId);
      } catch {
        result.batchErrors += 1;
      }
    }),
  );

  return result;
}

// LLM 优先构建 ledger：LLM 成功处理的 chunk 用 LLM 事实，失败批次的 chunk 回退正则抽取，
// 最终统一走 assembleLedger（去重 → 归一 → 合理性 → 冲突裁决）。
export async function buildFinancialFactLedgerWithLLM(
  chunks: EvidenceChunk[],
  sourceDates: Map<number, DateInfo> = new Map(),
  complete?: CompleteFn,
): Promise<FinancialFactLedger> {
  if (process.env.LEDGER_EXTRACTOR === 'regex') {
    return buildFinancialFactLedger(chunks, sourceDates);
  }

  const startedAt = performance.now();
  const llm = await extractFactsWithLLM(chunks, sourceDates, complete);
  const retryFacts = llm.batchErrors === 0 ? await retryMissingCoreMetrics(chunks, sourceDates, complete ?? defaultComplete, llm) : [];

  const fallbackFacts = chunks
    .filter((chunk) => isLedgerEligibleChunk(chunk) && !llm.processedChunkIds.has(chunk.evidenceId))
    .flatMap((chunk) => extractRegexFactsForChunk(chunk, sourceDates.get(chunk.sourceIndex)));

  const extraWarnings: string[] = [];
  if (llm.rejectedCount > 0) {
    extraWarnings.push(
      `Extraction: ${llm.rejectedCount} LLM-extracted candidate(s) failed literal verification against source text and were discarded.`,
    );
  }
  if (llm.batchErrors > 0) {
    extraWarnings.push(
      `Extraction: ${llm.batchErrors} LLM extraction batch(es) failed; affected chunks fell back to regex extraction.`,
    );
  }

  console.log(
    `[perf] ledger.llmExtraction: ${Math.round(performance.now() - startedAt)}ms llmFacts=${llm.facts.length} retryFacts=${retryFacts.length} rejected=${llm.rejectedCount} fallbackFacts=${fallbackFacts.length} batchErrors=${llm.batchErrors} processedChunks=${llm.processedChunkIds.size}`,
  );

  return assembleLedger([...llm.facts, ...retryFacts, ...fallbackFacts], collectMarketFacts(chunks, sourceDates), extraWarnings);
}
