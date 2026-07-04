// 处理 Tavily include_raw_content 返回的网页全文。
//
// 背景问题：SEC 10-K / 年报这类官方文档动辄十几万字，真正的分部营收、客户集中度、
// 财务数据往往埋在文档中后段（Item 7 MD&A、财务报表附注），而不是开头的封面/目录。
// evidence.ts 的 splitEvidenceChunks 只会从文本开头顺序切句，如果直接把全文塞进去，
// 大概率只切到封面摘要，等于白抓了全文——这就是"打开 include_raw_content 但没用"的坑。
//
// 这里用「关键词定位窗口」策略：保留文档开头一小段背景，再围绕 focusKeywords
// 命中的位置各取一段上下文。关键：每个窗口独立返回，交给 evidence.ts 分别切块，
// 避免把互不相邻的窗口拼成"伪连续文本"后跨窗口切句（会把不相关句子缝进同一 chunk）。

export type CurateOptions = {
  introChars?: number; // 文档开头保留多少字（公司/背景介绍）
  windowRadius?: number; // 每个关键词命中点前后各取多少字
  maxWindows?: number; // 最多取几个关键词窗口（合并重叠窗口后再截断）
  maxTotalChars?: number; // 展示用拼接文本的总字数上限（含开头）
};

export type CuratedWindow = {
  text: string;
  isIntro: boolean;
};

const DEFAULT_OPTIONS: Required<CurateOptions> = {
  introChars: 800,
  windowRadius: 500,
  maxWindows: 8,
  maxTotalChars: 6000,
};

// 业绩新闻稿：核心数字常在开头段落 + Business Outlook + GAAP/Non-GAAP 表格
export const EARNINGS_CURATE_OPTIONS: Required<CurateOptions> = {
  introChars: 3500,
  windowRadius: 800,
  maxWindows: 12,
  maxTotalChars: 12000,
};

// 年度财务窗口：10-K/年报里的利润表、经营现金流和 MD&A 往往不在文档开头。
// 这里给 financials 子问题一个更宽的窗口，优先保留可抽成年度 ledger 的表格/段落。
export const ANNUAL_FINANCIAL_CURATE_OPTIONS: Required<CurateOptions> = {
  introChars: 1200,
  windowRadius: 1100,
  maxWindows: 14,
  maxTotalChars: 14000,
};

const FINANCIAL_WINDOW_SCORE_PATTERNS: Array<{ pattern: RegExp; weight: number }> = [
  { pattern: /business outlook|plus or minus|\u00B1/i, weight: 6 },
  { pattern: /gaap net income|non-gaap net income/i, weight: 5 },
  { pattern: /diluted earnings per share|non-gaap.*eps|gaap.*eps|per diluted share/i, weight: 5 },
  { pattern: /net sales were|revenue of|net sales of|\$[\d,.]+\s*billion/i, weight: 4 },
  { pattern: /cash provided by operating|operating activities|operating cash flow/i, weight: 4 },
  { pattern: /strategic customer|supply commitment|take-or-pay|take or pay/i, weight: 4 },
  { pattern: /non-gaap gross margin|gaap gross margin|gross margin of/i, weight: 3 },
  { pattern: /compared to the (?:second|third) quarter|prior quarter|year ago/i, weight: 3 },
  { pattern: /quarterly business unit|CMBU|CDBU|MCBU|AEBU/i, weight: 4 },
  { pattern: /adjusted free cash flow|net capital expenditures|guidance|outlook for the fourth quarter/i, weight: 3 },
  { pattern: /fiscal q[1-4]\s*20\d{2}\s*highlights/i, weight: 8 },
];

const BALANCE_SHEET_WINDOW_PENALTY_PATTERNS = [
  /retained earnings/i,
  /common stock/i,
  /treasury stock/i,
  /additional paid-in capital/i,
  /stockholders'? equity/i,
  /total assets/i,
  /total liabilities/i,
];

export function isLikelyBalanceSheetWindow(text: string): boolean {
  if (!text.trim()) return false;
  const hasBalanceSheet = BALANCE_SHEET_WINDOW_PENALTY_PATTERNS.some((p) => p.test(text));
  const hasIncomeStatement =
    /net sales were|revenue of|gaap net income|non-gaap net income|operating cash flow|business outlook|diluted earnings per share/i.test(
      text,
    );
  return hasBalanceSheet && !hasIncomeStatement;
}

export function scoreFinancialWindow(text: string): number {
  if (isLikelyBalanceSheetWindow(text)) return -20;
  let score = 0;
  for (const { pattern, weight } of FINANCIAL_WINDOW_SCORE_PATTERNS) {
    if (pattern.test(text)) score += weight;
  }
  return score;
}

export function isLikelyEarningsRelease(title: string, keywords: string[] = []): boolean {
  if (/earnings|fiscal 20\d{2} results|quarter fiscal|业绩|财报|8-k/i.test(title)) return true;
  return keywords.some((k) =>
    /business outlook|net sales were|gaap net income|non-gaap net income|diluted earnings/i.test(k),
  );
}

// 从业绩新闻稿/8-K 全文中 regex 抽取 net sales、GAAP/Non-GAAP、Business Outlook、SCA 等硬数字段落。
// 关键词窗口可能命中 slide/广告页而漏掉表格区，此函数保证财务块进入 evidence。
const EARNINGS_METRIC_SECTIONS: Array<{ pattern: RegExp; maxLen: number }> = [
  {
    pattern:
      /(?:Fiscal Q\d[\s\S]{0,80}highlights|net sales were|Revenue of)[\s\S]{0,1600}?(?:Non-GAAP gross margin|Operating cash flow|Business Outlook|strategic customer|supply agreement|FORWARD)/i,
    maxLen: 2000,
  },
  {
    pattern:
      /(?:quarter|period|three months|fiscal quarter)[\s\S]{0,180}?ended(?:\s+on)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},\s+20\d{2}[\s\S]{0,1400}?(?:Revenue|net sales|GAAP net income|Non-GAAP net income|Business Outlook|$)/i,
    maxLen: 1800,
  },
  {
    pattern: /GAAP net income[\s\S]{0,700}?(?:Non-GAAP net income|Operating cash flow|Business Outlook|$)/i,
    maxLen: 900,
  },
  {
    pattern: /Non-GAAP net income[\s\S]{0,700}?(?:Non-GAAP gross margin|Operating cash flow|Business Outlook|$)/i,
    maxLen: 900,
  },
  {
    pattern: /Non-GAAP gross margin[\s\S]{0,500}?(?:Operating cash flow|adjusted free cash flow|Business Outlook|$)/i,
    maxLen: 600,
  },
  {
    pattern: /Operating cash flow[\s\S]{0,500}?(?:adjusted free cash flow|Business Outlook|strategic customer|supply agreement|FORWARD|$)/i,
    maxLen: 700,
  },
  {
    pattern: /adjusted free cash flow[\s\S]{0,500}?(?:net capital expenditures|Business Outlook|Quarterly Business Unit|strategic customer|supply agreement|$)/i,
    maxLen: 650,
  },
  {
    pattern: /net capital expenditures[\s\S]{0,450}?(?:Business Outlook|Quarterly Business Unit|strategic customer|supply agreement|$)/i,
    maxLen: 550,
  },
  {
    pattern:
      /net sales of \$[\d.]+ billion plus or minus \$[\d.]+ billion[\s\S]{0,400}?(?:Quarterly Business Unit|strategic customer|supply agreement|FORWARD|$)/i,
    maxLen: 550,
  },
  {
    pattern:
      /Business Outlook[\s\S]{0,1400}?(?:Quarterly Business Unit|strategic customer|supply agreement|CONSOLIDATED|About |FORWARD|$)/i,
    maxLen: 1600,
  },
  {
    pattern:
      /Quarterly Business Unit Financial Results[\s\S]{0,1800}?(?:Business Outlook|strategic customer|supply agreement|FORWARD|$)/i,
    maxLen: 2000,
  },
  {
    pattern:
      /(?:Cloud Memory Business Unit|CMBU)[\s\S]{0,1200}?(?:Automotive and Embedded Business Unit|AEBU|Business Outlook|$)/i,
    maxLen: 1400,
  },
  {
    pattern:
      /(?:strategic customer|supply agreement|long-term supply)[\s\S]{0,900}?(?:take-or-pay|take or pay|supply commitment|price floor|$)/i,
    maxLen: 1000,
  },
];

function normalizeExtractedFinancialText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\$(\d+)\.\s+(\d+)/g, '$$$1.$2')
    .replace(/(\d)\.\s+(\d)/g, '$1.$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasEarningsReleaseMetrics(text: string): boolean {
  const blob = normalizeExtractedFinancialText(text.slice(0, 80_000));
  return (
    /(?:net sales were|revenue of|net sales of)\s+\$?[\d.]+ billion/i.test(blob) &&
    /(?:gaap|non-gaap) net income/i.test(blob) &&
    /business outlook/i.test(blob)
  );
}

export function extractEarningsMetricWindows(rawContent: string): string[] {
  const text = normalizeExtractedFinancialText(rawContent);
  if (!text) return [];
  if (!/net sales|gaap net income|business outlook/i.test(text)) return [];

  const windows: string[] = [];
  const seen = new Set<string>();

  for (const { pattern, maxLen } of EARNINGS_METRIC_SECTIONS) {
    const match = pattern.exec(text);
    if (!match) continue;
    const slice = match[0].trim().slice(0, maxLen);
    const key = slice.slice(0, 80);
    if (seen.has(key) || slice.length < 40) continue;
    seen.add(key);
    windows.push(slice);
  }

  return windows;
}

const ANNUAL_METRIC_SECTIONS: Array<{ pattern: RegExp; maxLen: number }> = [
  {
    pattern:
      /Consolidated Statements? of Operations[\s\S]{0,3200}?(?:Consolidated Statements? of Comprehensive|Consolidated Balance Sheets|Consolidated Statements? of Cash Flows|Notes to Consolidated|$)/i,
    maxLen: 3400,
  },
  {
    pattern:
      /Results of Operations[\s\S]{0,3000}?(?:Liquidity and Capital Resources|Financial Condition|Operating Activities|Investing Activities|$)/i,
    maxLen: 3200,
  },
  {
    pattern:
      /(?:Years ended|Year ended|Fiscal year)[\s\S]{0,2600}?(?:Net sales|Revenue|Total revenue)[\s\S]{0,1800}?(?:Net income|Net loss|Operating cash flow|$)/i,
    maxLen: 3600,
  },
  {
    pattern:
      /(?:Net cash provided by operating activities|cash provided by operating activities|Operating cash flow)[\s\S]{0,1800}?(?:capital expenditures|free cash flow|financing activities|$)/i,
    maxLen: 2200,
  },
  {
    pattern:
      /Non-GAAP[\s\S]{0,1800}?(?:net income|gross margin|diluted earnings per share)[\s\S]{0,1800}?(?:GAAP|reconciliation|$)/i,
    maxLen: 2600,
  },
];

export function extractAnnualMetricWindows(rawContent: string): string[] {
  const text = normalizeExtractedFinancialText(rawContent);
  if (!text) return [];
  if (!/annual report|form 10-k|fiscal year|years ended|Consolidated Statements?|Results of Operations/i.test(text)) {
    return [];
  }

  const windows: string[] = [];
  const seen = new Set<string>();

  for (const { pattern, maxLen } of ANNUAL_METRIC_SECTIONS) {
    const match = pattern.exec(text);
    if (!match) continue;
    const slice = match[0].trim().slice(0, maxLen);
    const key = slice.slice(0, 100);
    if (seen.has(key) || slice.length < 80) continue;
    seen.add(key);
    windows.push(slice);
  }

  return windows;
}

// 关键词窗口里常见的广告/导流文案特征（财经聚合页、券商开户页混入正文时）
const AD_WINDOW_PATTERNS =
  /APY|开户|佣金|扫码下载|moomoo|立即注册|限时优惠|unlock up to|sign up now|download the app/i;

export function isLikelyAdWindow(text: string): boolean {
  return AD_WINDOW_PATTERNS.test(text);
}

// 返回结构化窗口列表，供 planner 按窗口分别切块。
export function curateOfficialContentWindows(
  rawContent: string,
  focusKeywords: string[],
  fallbackContent: string,
  options: CurateOptions = {},
  prioritizeFinancial = false,
): CuratedWindow[] {
  const { introChars, windowRadius, maxWindows } = {
    ...DEFAULT_OPTIONS,
    ...options,
  };

  const text = rawContent.trim();
  if (!text) return [{ text: fallbackContent, isIntro: false }];

  const intro = text.slice(0, introChars).trim();
  const rest = text.slice(introChars);
  const windows = extractKeywordWindows(rest, focusKeywords, windowRadius, maxWindows, prioritizeFinancial);

  const metricWindows = prioritizeFinancial
    ? [...extractEarningsMetricWindows(text), ...extractAnnualMetricWindows(text)].filter(
        (w) => !isLikelyBalanceSheetWindow(w),
      )
    : [];

  if (metricWindows.length === 0 && windows.length === 0) {
    return [{ text: `${intro}\n\n${fallbackContent}`.trim(), isIntro: true }];
  }

  const filteredWindows = windows.filter((w) => !isLikelyBalanceSheetWindow(w));

  // 硬抽取的财务块优先于 intro/关键词窗口，确保 net sales / Outlook 进入 evidence
  const includeIntro = metricWindows.length === 0;
  return [
    ...metricWindows.map((w) => ({ text: w, isIntro: false })),
    ...(includeIntro ? [{ text: intro, isIntro: true }] : []),
    ...filteredWindows.map((w) => ({ text: w, isIntro: false })),
  ];
}

// 拼接窗口文本，供分级/展示/日期推断使用（不参与跨窗口切块）。
export function formatCuratedWindowsText(
  windows: CuratedWindow[],
  maxTotalChars: number = DEFAULT_OPTIONS.maxTotalChars,
): string {
  const combined = windows.map((w) => w.text).join('\n…\n');
  return combined.length > maxTotalChars ? `${combined.slice(0, maxTotalChars)}…` : combined;
}

// 向后兼容：返回拼接后的展示文本
export function curateOfficialContent(
  rawContent: string,
  focusKeywords: string[],
  fallbackContent: string,
  options: CurateOptions = {},
): string {
  const { maxTotalChars } = { ...DEFAULT_OPTIONS, ...options };
  const windows = curateOfficialContentWindows(rawContent, focusKeywords, fallbackContent, options);
  return formatCuratedWindowsText(windows, maxTotalChars);
}

type Range = { start: number; end: number };

// 在长文本里定位 focusKeywords 命中位置，各取一段上下文窗口；
// 按出现顺序排序，重叠/相邻的窗口合并，避免同一段内容被重复摘出占用篇幅。
function extractKeywordWindows(
  text: string,
  keywords: string[],
  radius: number,
  maxWindows: number,
  prioritizeFinancial = false,
): string[] {
  const cleanKeywords = keywords.map((k) => k.trim()).filter(Boolean);
  if (cleanKeywords.length === 0) return [];

  const lower = text.toLowerCase();
  const ranges: Range[] = [];

  for (const kw of cleanKeywords) {
    const kwLower = kw.toLowerCase();
    let pos = lower.indexOf(kwLower);
    while (pos !== -1) {
      const start = Math.max(0, pos - radius);
      const end = Math.min(text.length, pos + kw.length + radius);
      const slice = text.slice(start, end).trim();
      // 在合并前先丢掉纯广告命中，避免广告关键词把相邻正文窗口一起污染或误杀
      if (!isLikelyAdWindow(slice)) {
        ranges.push({ start, end });
      }
      pos = lower.indexOf(kwLower, pos + kw.length);
    }
  }

  if (ranges.length === 0) return [];

  ranges.sort((a, b) => a.start - b.start);

  const merged: Range[] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) {
      last.end = Math.max(last.end, r.end);
    } else {
      merged.push({ ...r });
    }
  }

  const ordered = prioritizeFinancial
    ? [...merged].sort((a, b) => {
        const scoreB = scoreFinancialWindow(text.slice(b.start, b.end));
        const scoreA = scoreFinancialWindow(text.slice(a.start, a.end));
        return scoreB - scoreA;
      })
    : merged;

  return ordered
    .slice(0, maxWindows)
    .map((r) => text.slice(r.start, r.end).trim())
    .filter((w) => w.length > 0);
}
