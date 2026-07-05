import type { EvidenceChunk } from './evidence';
import type { DateInfo } from './date-infer';

export type FinancialMetric =
  | 'revenue'
  | 'gaap_net_income'
  | 'gaap_eps'
  | 'non_gaap_net_income'
  | 'non_gaap_eps'
  | 'gross_margin'
  | 'operating_cash_flow'
  | 'free_cash_flow'
  | 'capital_expenditures'
  | 'guidance_revenue'
  | 'guidance_eps'
  | 'guidance_margin'
  | 'segment_revenue'
  | 'segment_gross_margin'
  | 'segment_operating_margin';

export type FinancialFactCategory =
  | 'annual_financials'
  | 'quarterly_latest_earnings'
  | 'guidance'
  | 'segment_revenue'
  | 'unclassified';

export type MarketMetric =
  | 'stock_price'
  | 'market_cap'
  | 'forward_pe'
  | 'trailing_pe'
  | 'fifty_two_week_high'
  | 'fifty_two_week_low'
  | 'analyst_price_target';

export type FinancialFact = {
  category: FinancialFactCategory;
  period: string;
  metric: FinancialMetric;
  label: string;
  basis?:
    | 'GAAP'
    | 'Non-GAAP'
    | 'Consolidated'
    | 'Segment'
    | 'Guidance'
    | 'GAAP Guidance'
    | 'Non-GAAP Guidance';
  segment?: string;
  value: string;
  unit: string;
  // 归一化数值，用于冲突裁决与数字审计：USD 统一为百万美元，% 为百分点，USD/share 为美元。
  // 无法解析时为 undefined（该 fact 不参与数值比较）。
  amount?: number;
  evidenceId: string;
  tier: EvidenceChunk['tier'];
  sourceTitle: string;
  periodEndDate?: string;
  sourceDate?: string;
  sourceDateKind?: DateInfo['source'];
};

export type MarketFact = {
  metric: MarketMetric;
  label: string;
  value: string;
  unit: string;
  asOfDate?: string;
  sourceDate?: string;
  sourceDateKind?: DateInfo['source'];
  evidenceId: string;
  tier: EvidenceChunk['tier'];
  sourceTitle: string;
};

// 同一复合主键 (category, period, metric, basis, segment, unit) 下同级官方来源数值对不上时，
// 整组事实从 ledger 移除并记录在这里；报告必须写明数据冲突，不得采用任一数值。
export type LedgerConflict = {
  period: string;
  metric: FinancialMetric;
  label: string;
  basis?: FinancialFact['basis'];
  segment?: string;
  candidates: Array<{
    value: string;
    unit: string;
    evidenceId: string;
    tier: EvidenceChunk['tier'];
    sourceTitle: string;
  }>;
};

export type FinancialFactLedger = {
  facts: FinancialFact[];
  marketFacts: MarketFact[];
  conflicts: LedgerConflict[];
  warnings: string[];
};

type FactPattern = {
  metric: FinancialMetric;
  label: string;
  basis?: FinancialFact['basis'];
  pattern: RegExp;
  valueGroup?: number;
  unit: string;
};

const MONEY = '\\$?([\\d,.]+)\\s*(billion|million)';
const LARGE_MONEY = '\\$?([\\d,.]+)\\s*(trillion|billion|million)';
// 必须以数字开头，避免 [\d,.]+ 把句号等标点当成 EPS 值。
const EPS = '\\$?(\\d[\\d,]*(?:\\.\\d+)?)';
const PCT = '([\\d,.]+)\\s*%';

const FACT_PATTERNS: FactPattern[] = [
  {
    metric: 'revenue',
    label: 'Revenue / net sales',
    basis: 'Consolidated',
    pattern: new RegExp(`(?:revenue of|net sales were|net sales of)\\s+${MONEY}`, 'i'),
    unit: 'USD',
  },
  {
    metric: 'gaap_net_income',
    label: 'GAAP net income',
    basis: 'GAAP',
    pattern: new RegExp(`GAAP net income[^.\\n]{0,80}?${MONEY}`, 'i'),
    unit: 'USD',
  },
  {
    metric: 'gaap_eps',
    label: 'GAAP EPS',
    basis: 'GAAP',
    // 锚定 "净利润金额, or $X per share" 结构，[^$\n] 防止跨句借用 Non-GAAP 的 EPS。
    pattern: new RegExp(
      `(?<!Non-)GAAP net income[^$\\n]{0,40}?\\$[\\d,.]+\\s*(?:billion|million),?\\s*or\\s+\\$(\\d[\\d,]*(?:\\.\\d+)?)\\s*per (?:diluted\\s+)?share`,
      'i',
    ),
    unit: 'USD/share',
  },
  {
    metric: 'gaap_eps',
    label: 'GAAP EPS',
    basis: 'GAAP',
    pattern: new RegExp(`(?<!Non-)GAAP (?:diluted )?(?:earnings per share|EPS)[^.\\n]{0,40}?${EPS}`, 'i'),
    unit: 'USD/share',
  },
  {
    metric: 'non_gaap_net_income',
    label: 'Non-GAAP net income',
    basis: 'Non-GAAP',
    pattern: new RegExp(`Non-GAAP net income[^.\\n]{0,100}?${MONEY}`, 'i'),
    unit: 'USD',
  },
  {
    metric: 'non_gaap_eps',
    label: 'Non-GAAP EPS',
    basis: 'Non-GAAP',
    pattern: new RegExp(`Non-GAAP (?:diluted )?(?:EPS|earnings per share)[^.\\n]{0,40}?${EPS}`, 'i'),
    unit: 'USD/share',
  },
  {
    metric: 'non_gaap_eps',
    label: 'Non-GAAP EPS',
    basis: 'Non-GAAP',
    pattern: new RegExp(
      `Non-GAAP net income[^$\\n]{0,40}?\\$[\\d,.]+\\s*(?:billion|million),?\\s*or\\s+\\$(\\d[\\d,]*(?:\\.\\d+)?)\\s*per (?:diluted\\s+)?share`,
      'i',
    ),
    unit: 'USD/share',
  },
  {
    metric: 'gross_margin',
    label: 'GAAP gross margin',
    basis: 'GAAP',
    pattern: new RegExp(`(?:^|[^-\\w])GAAP\\s+gross margin[^.\\n]{0,100}?${PCT}`, 'i'),
    valueGroup: 1,
    unit: '%',
  },
  {
    metric: 'gross_margin',
    label: 'Non-GAAP gross margin',
    basis: 'Non-GAAP',
    pattern: new RegExp(`Non-GAAP\\s+gross margin[^.\\n]{0,100}?${PCT}`, 'i'),
    unit: '%',
  },
  {
    metric: 'gross_margin',
    label: 'Gross margin',
    basis: 'Consolidated',
    pattern: new RegExp(`(?<!GAAP\\s)(?<!Non-GAAP\\s)gross margin[^.\\n]{0,100}?${PCT}`, 'i'),
    unit: '%',
  },
  {
    metric: 'operating_cash_flow',
    label: 'Operating cash flow',
    pattern: new RegExp(`(?:operating cash flow|cash provided by operating activities)[^.\\n]{0,100}?${MONEY}`, 'i'),
    unit: 'USD',
  },
  {
    metric: 'free_cash_flow',
    label: 'Free cash flow',
    pattern: new RegExp(`(?:adjusted free cash flow|free cash flow)[^.\\n]{0,100}?${MONEY}`, 'i'),
    unit: 'USD',
  },
  {
    metric: 'capital_expenditures',
    label: 'Capital expenditures',
    pattern: new RegExp(`(?:net capital expenditures|capital expenditures)[^.\\n]{0,100}?${MONEY}`, 'i'),
    unit: 'USD',
  },
  {
    metric: 'guidance_revenue',
    label: 'Guidance revenue',
    basis: 'Guidance',
    pattern: new RegExp(`(?:Business Outlook|guidance)[\\s\\S]{0,800}?(?:net sales|revenue)[^.\\n]{0,120}?${MONEY}`, 'i'),
    unit: 'USD',
  },
  {
    metric: 'guidance_eps',
    label: 'Guidance EPS',
    basis: 'Guidance',
    pattern: new RegExp(`(?:Business Outlook|guidance)[\\s\\S]{0,1000}?(?:Non-GAAP\\s+)?EPS[^.\\n]{0,100}?${EPS}`, 'i'),
    unit: 'USD/share',
  },
  {
    metric: 'guidance_margin',
    label: 'GAAP guidance margin',
    basis: 'GAAP Guidance',
    pattern: new RegExp(`(?:Business Outlook|guidance)[\\s\\S]{0,1000}?(?:^|[^-\\w])GAAP\\s+gross margin[^.\\n]{0,100}?${PCT}`, 'i'),
    valueGroup: 1,
    unit: '%',
  },
  {
    metric: 'guidance_margin',
    label: 'Non-GAAP guidance margin',
    basis: 'Non-GAAP Guidance',
    pattern: new RegExp(`(?:Business Outlook|guidance)[\\s\\S]{0,1000}?Non-GAAP\\s+gross margin[^.\\n]{0,100}?${PCT}`, 'i'),
    unit: '%',
  },
  {
    metric: 'guidance_margin',
    label: 'Guidance margin',
    basis: 'Guidance',
    pattern: new RegExp(`(?:Business Outlook|guidance)[\\s\\S]{0,1000}?(?<!GAAP\\s)(?<!Non-GAAP\\s)gross margin[^.\\n]{0,100}?${PCT}`, 'i'),
    unit: '%',
  },
];

type MarketPattern = {
  metric: MarketMetric;
  label: string;
  pattern: RegExp;
  valueGroup?: number;
  unit: string;
};

const MARKET_PATTERNS: MarketPattern[] = [
  {
    metric: 'stock_price',
    label: 'Stock/share price',
    pattern: /(?:stock price|share price|last close|closing price|closed at|收盘价|股价)[^.\n。]{0,100}?\$?([\d,]+(?:\.\d+)?)(?:\s*(?:per share|美元|USD))?/i,
    unit: 'USD/share',
  },
  {
    metric: 'market_cap',
    label: 'Market capitalization',
    pattern: new RegExp(`(?:market cap|market capitalization|市值)[^.\\n。]{0,100}?${LARGE_MONEY}`, 'i'),
    unit: 'USD',
  },
  {
    metric: 'forward_pe',
    label: 'Forward P/E',
    pattern: /(?:forward\s*P\/?E|forward\s*PE|前瞻市盈率)[^.\n。]{0,80}?([\d,]+(?:\.\d+)?)\s*x?/i,
    unit: 'x',
  },
  {
    metric: 'trailing_pe',
    label: 'Trailing P/E',
    pattern: /(?:trailing\s*P\/?E|trailing\s*PE|市盈率)[^.\n。]{0,80}?([\d,]+(?:\.\d+)?)\s*x?/i,
    unit: 'x',
  },
  {
    metric: 'fifty_two_week_high',
    label: '52-week high',
    pattern: /(?:52-week high|52 week high|52周高点|52周最高)[^.\n。]{0,80}?\$?([\d,]+(?:\.\d+)?)/i,
    unit: 'USD/share',
  },
  {
    metric: 'fifty_two_week_low',
    label: '52-week low',
    pattern: /(?:52-week low|52 week low|52周低点|52周最低)[^.\n。]{0,80}?\$?([\d,]+(?:\.\d+)?)/i,
    unit: 'USD/share',
  },
  {
    metric: 'analyst_price_target',
    label: 'Analyst price target',
    pattern: /(?:price target|target price|目标价)[^.\n。]{0,100}?\$?([\d,]+(?:\.\d+)?)/i,
    unit: 'USD/share',
  },
];

export function normalizeText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\$(\d+)\.\s+(\d+)/g, '$$$1.$2')
    .replace(/(\d)\.\s+(\d)/g, '$1.$2')
    .replace(/\s+/g, ' ')
    .trim();
}

const MONTH_DATE =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\s+\\d{1,2},\\s+20\\d{2}';

export function inferPeriodEndDate(text: string): string | undefined {
  const patterns = [
    new RegExp(`(?:quarter|period|three months|fiscal quarter)[^.\\n]{0,80}?ended(?:\\s+on)?\\s+(${MONTH_DATE})`, 'i'),
    new RegExp(`(?:for the quarter ended|quarter ended)\\s+(${MONTH_DATE})`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return match[1].replace(/\s+/g, ' ');
  }
  return undefined;
}

function inferAsOfDate(text: string): string | undefined {
  const english = new RegExp(`(?:as of|through|截至|截止)[^\\n。]{0,30}?(${MONTH_DATE})`, 'i').exec(text);
  if (english) return english[1].replace(/\s+/g, ' ');

  const chinese = /(?:截至|截止)\s*(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日/.exec(text);
  if (chinese) return `${chinese[1]}-${chinese[2].padStart(2, '0')}-${chinese[3].padStart(2, '0')}`;

  const iso = /(?:as of|through|截至|截止)[^\n。]{0,30}?(20\d{2}-\d{1,2}-\d{1,2})/i.exec(text);
  if (iso) return iso[1];

  return undefined;
}

const QUARTER_WORDS: Record<string, string> = { first: '1', second: '2', third: '3', fourth: '4' };

function inferPeriodFromText(text: string): string | undefined {
  const fqDash = /\bFQ([1-4])-(\d{2})\b/i.exec(text);
  if (fqDash) return `FQ${fqDash[1]}-${fqDash[2]}`;

  const qFy = /(?:Fiscal\s+)?Q([1-4])\s*(?:FY|fiscal)?\s*(20\d{2}|\d{2})/i.exec(text);
  if (qFy) return `FQ${qFy[1]}-${String(qFy[2]).slice(-2)}`;

  const wordQ = /(first|second|third|fourth)\s+quarter\s+(?:of\s+)?fiscal\s+(?:year\s+)?(20\d{2})/i.exec(text);
  if (wordQ) return `FQ${QUARTER_WORDS[wordQ[1].toLowerCase()]}-${wordQ[2].slice(-2)}`;

  const fy = /\bFY\s*(20\d{2}|\d{2})\b|fiscal(?:\s+year)?\s+(20\d{2})/i.exec(text);
  if (fy) return `FY${String(fy[1] ?? fy[2]).slice(-2)}`;

  return undefined;
}

function inferPeriod(chunk: EvidenceChunk): string {
  return inferPeriodFromText(`${chunk.title} ${chunk.text}`) ?? 'Unspecified period';
}

// 数字所在位置的局部窗口优先于 chunk 级推断：10-Q 里同一 chunk 常混多个季度的数字，
// 按 chunk 统一定期间会把 FQ1/FQ2/FQ3 全标成 FY，制造假冲突。
export function inferPeriodAt(chunk: EvidenceChunk, text: string, index: number): string {
  const window = text.slice(Math.max(0, index - 120), index + 260);
  return inferPeriodFromText(window) ?? inferPeriod(chunk);
}

function formatMoney(value: string, scale: string): string {
  const n = Number.parseFloat(value.replace(/,/g, ''));
  if (!Number.isFinite(n)) return `${value} ${scale}`;
  if (/million/i.test(scale)) return `$${(n / 1000).toFixed(3)}B`;
  return `$${n.toString()}B`;
}

function trimNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatMoneyAuto(value: string, scale?: string, context = ''): string {
  const negative = /^\(.+\)$/.test(value.trim());
  const n = Number.parseFloat(value.replace(/[(),]/g, ''));
  if (!Number.isFinite(n)) return value;
  const signed = negative ? -n : n;

  if (scale && /trillion/i.test(scale)) return `$${trimNumber(signed)}T`;
  if (scale && /billion/i.test(scale)) return `$${trimNumber(signed)}B`;
  if (scale && /million/i.test(scale)) return `$${trimNumber(signed / 1000)}B`;

  // 10-K 表格常写 "in millions"，但每一行数值未重复单位。
  if (/in millions|millions of dollars|amounts in millions/i.test(context) || Math.abs(signed) >= 1000) {
    return `$${trimNumber(signed / 1000)}B`;
  }

  return `$${trimNumber(signed)}B`;
}

function formatLargeMoney(value: string, scale: string): string {
  const n = Number.parseFloat(value.replace(/,/g, ''));
  if (!Number.isFinite(n)) return `${value} ${scale}`;
  if (/trillion/i.test(scale)) return `$${trimNumber(n)}T`;
  if (/billion/i.test(scale)) return `$${trimNumber(n)}B`;
  return `$${trimNumber(n / 1000)}B`;
}

function makeFact(
  chunk: EvidenceChunk,
  pattern: FactPattern,
  match: RegExpExecArray,
  text: string,
  sourceDate?: DateInfo,
): FinancialFact {
  const valueIdx = pattern.valueGroup ?? 1;
  const rawValue = match[valueIdx];
  const scaleOrUnit = match[valueIdx + 1];
  const isMoney = pattern.unit === 'USD';
  const isPct = pattern.unit === '%';
  const periodEndDate = inferPeriodEndDate(`${chunk.title} ${chunk.text}`);
  const period = inferPeriodAt(chunk, text, match.index);

  return {
    category:
      pattern.metric === 'guidance_revenue' ||
      pattern.metric === 'guidance_eps' ||
      pattern.metric === 'guidance_margin'
        ? 'guidance'
        : /^FQ/i.test(period)
          ? 'quarterly_latest_earnings'
          : 'unclassified',
    period,
    metric: pattern.metric,
    label: pattern.label,
    basis: pattern.basis,
    value: isMoney ? formatMoney(rawValue, scaleOrUnit) : rawValue,
    unit: isPct ? '%' : pattern.unit,
    evidenceId: chunk.evidenceId,
    tier: chunk.tier,
    sourceTitle: chunk.title,
    periodEndDate,
    sourceDate: sourceDate?.source !== 'unknown' ? sourceDate?.date : undefined,
    sourceDateKind: sourceDate?.source,
  };
}

// segment 名不能以功能词开头/结尾，也不能是财务句子片段（"per diluted share"、"for the fourth quarter" 这类）。
const SEGMENT_EDGE_STOPWORDS = /^(?:and|or|for|the|of|per|versus|vs|to|in|with|from|by|a|an)\b|\b(?:and|or|for|the|of|per|versus|vs|to|in|with|from|by|a|an)$/i;
const SEGMENT_JUNK_CONTENT = /per\s+diluted|diluted\s+share|\bquarter\b|\bfiscal\b|\byear\b|billion|million|respectively|compared|Technology|Inc\b|Corp|Company|Holdings|Reports?\b/i;

function isValidSegmentName(name: string): boolean {
  const n = name.trim();
  if (n.length < 3) return false;
  if (SEGMENT_EDGE_STOPWORDS.test(n)) return false;
  if (SEGMENT_JUNK_CONTENT.test(n)) return false;
  return true;
}

function extractSegmentFacts(chunk: EvidenceChunk, sourceDate?: DateInfo): FinancialFact[] {
  const text = normalizeText(chunk.text);
  const facts: FinancialFact[] = [];
  const periodEndDate = inferPeriodEndDate(`${chunk.title} ${chunk.text}`);
  const sourceDateValue = sourceDate?.source !== 'unknown' ? sourceDate?.date : undefined;
  // 每个词都必须大写开头（允许 and/& 连接词），去掉 i 标志防止小写句子片段被当成分部名。
  const pattern = /\b((?:[A-Z][A-Za-z0-9&/-]*)(?:\s+(?:and\s+|&\s+)?[A-Z][A-Za-z0-9&/-]*){0,5})\b[^.:\n]{0,80}?\$?([\d,.]+)\s*(billion|million)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const segment = match[1].trim();
    if (/GAAP|EPS|Revenue|Outlook|Fiscal|Quarterly/i.test(segment)) continue;
    if (!isValidSegmentName(segment)) continue;
    facts.push({
      category: 'segment_revenue',
      period: inferPeriodAt(chunk, text, match.index),
      metric: 'segment_revenue',
      label: 'Segment revenue',
      basis: 'Segment',
      segment,
      value: formatMoney(match[2], match[3]),
      unit: 'USD',
      evidenceId: chunk.evidenceId,
      tier: chunk.tier,
      sourceTitle: chunk.title,
      periodEndDate,
      sourceDate: sourceDateValue,
      sourceDateKind: sourceDate?.source,
    });
  }
  return facts.slice(0, 12);
}

function extractSegmentMarginFacts(chunk: EvidenceChunk, sourceDate?: DateInfo): FinancialFact[] {
  const text = normalizeText(chunk.text);
  if (!/segment|business unit|CMBU|CDBU|MCBU|AEBU|Data Center|Gaming|Automotive|Client|Embedded/i.test(text)) {
    return [];
  }

  const facts: FinancialFact[] = [];
  const periodEndDate = inferPeriodEndDate(`${chunk.title} ${chunk.text}`);
  const sourceDateValue = sourceDate?.source !== 'unknown' ? sourceDate?.date : undefined;
  const pattern =
    /\b(CMBU|CDBU|MCBU|AEBU|Data Center|Gaming|Automotive|Embedded|Client|HPC|Smartphone|IoT|(?!Quarterly Business Unit\b)[A-Z][A-Za-z0-9&/ -]{2,45} Business Unit)\b[^.\n]{0,180}?(?:gross margin|毛利率)[^.\n]{0,40}?([\d,.]+)\s*%[^.\n]{0,160}?(?:operating margin|operating income margin|营业利润率)[^.\n]{0,40}?([\d,.]+)\s*%/gi;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const segment = match[1].trim();
    if (/GAAP|EPS|Revenue|Outlook|Fiscal|Quarterly|Consolidated/i.test(segment)) continue;
    if (!isValidSegmentName(segment)) continue;
    const period = inferPeriodAt(chunk, text, match.index);

    facts.push({
      category: 'segment_revenue',
      period,
      metric: 'segment_gross_margin',
      label: 'Segment gross margin',
      basis: 'Segment',
      segment,
      value: match[2],
      unit: '%',
      evidenceId: chunk.evidenceId,
      tier: chunk.tier,
      sourceTitle: chunk.title,
      periodEndDate,
      sourceDate: sourceDateValue,
      sourceDateKind: sourceDate?.source,
    });
    facts.push({
      category: 'segment_revenue',
      period,
      metric: 'segment_operating_margin',
      label: 'Segment operating margin',
      basis: 'Segment',
      segment,
      value: match[3],
      unit: '%',
      evidenceId: chunk.evidenceId,
      tier: chunk.tier,
      sourceTitle: chunk.title,
      periodEndDate,
      sourceDate: sourceDateValue,
      sourceDateKind: sourceDate?.source,
    });
  }

  return facts.slice(0, 16);
}

type AnnualRowRule = {
  metric: FinancialMetric;
  label: string;
  basis?: FinancialFact['basis'];
  rowPattern: RegExp;
  valueKind: 'money' | 'pct';
};

const ANNUAL_ROW_RULES: AnnualRowRule[] = [
  {
    metric: 'revenue',
    label: 'Revenue / net sales',
    basis: 'Consolidated',
    rowPattern: /(?:net sales|total revenue|net revenue|revenue)(?!\s*(?:growth|by|from))/i,
    valueKind: 'money',
  },
  {
    metric: 'non_gaap_net_income',
    label: 'Non-GAAP net income',
    basis: 'Non-GAAP',
    rowPattern: /non-gaap\s+net income/i,
    valueKind: 'money',
  },
  {
    metric: 'gaap_net_income',
    label: 'GAAP net income',
    basis: 'GAAP',
    rowPattern: /(?:^|[^-])(?:GAAP\s+)?net income(?:\s+attributable to [A-Za-z ]+)?(?!\s+per share| margin)/i,
    valueKind: 'money',
  },
  {
    metric: 'gross_margin',
    label: 'Gross margin',
    rowPattern: /(?:gross margin|gross profit margin)/i,
    valueKind: 'pct',
  },
  {
    metric: 'operating_cash_flow',
    label: 'Operating cash flow',
    rowPattern: /(?:net cash provided by operating activities|cash provided by operating activities|operating cash flow)/i,
    valueKind: 'money',
  },
];

export function hasAnnualContext(text: string): boolean {
  return /annual report|form 10-k|fiscal year|years ended|year ended|Consolidated Statements?|Results of Operations/i.test(
    text,
  );
}

function extractAnnualYears(text: string): string[] {
  if (!hasAnnualContext(text)) return [];
  const now = new Date();
  const maxAllowedYear = now.getFullYear() + 1;

  const collect = (slice: string): string[] => {
    const seen = new Set<string>();
    const years: string[] = [];
    const pattern = /\b(20\d{2})\b/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(slice)) !== null) {
      const year = Number.parseInt(match[1], 10);
      if (year < 2020 || year > maxAllowedYear) continue;
      if (seen.has(match[1])) continue;
      seen.add(match[1]);
      years.push(match[1]);
      if (years.length >= 5) break;
    }
    return years;
  };

  const header =
    /(?:years ended|year ended|fiscal years? ended|fiscal year)[\s\S]{0,220}?\b20\d{2}\b[\s\S]{0,120}?\b20\d{2}\b/i.exec(
      text,
    );
  if (header) {
    const years = collect(header[0]);
    if (years.length >= 2) return years;
  }

  return collect(text);
}

function rowSlices(text: string, rule: AnnualRowRule): string[] {
  const slices: string[] = [];
  const flags = rule.rowPattern.flags.includes('g') ? rule.rowPattern.flags : `${rule.rowPattern.flags}g`;
  const pattern = new RegExp(rule.rowPattern.source, flags);
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const before = text.slice(Math.max(0, match.index - 16), match.index);
    if (rule.metric === 'gaap_net_income' && /Non-GAAP\s*$/i.test(before)) {
      pattern.lastIndex = match.index + Math.max(match[0].length, 1);
      continue;
    }
    slices.push(text.slice(match.index, match.index + 520));
    pattern.lastIndex = match.index + Math.max(match[0].length, 1);
  }
  return slices;
}

function extractAnnualValues(row: string, valueKind: AnnualRowRule['valueKind']): string[] {
  if (valueKind === 'pct') {
    return [...row.matchAll(/(-?\d{1,3}(?:\.\d+)?)\s*%/g)].map((m) => m[1]).slice(0, 5);
  }

  const values: string[] = [];
  const moneyPattern = /\(?-?[\d,]+(?:\.\d+)?\)?\s*(?:billion|million)?/gi;
  let match: RegExpExecArray | null;
  while ((match = moneyPattern.exec(row)) !== null) {
    const token = match[0].trim();
    if (!/[0-9]/.test(token)) continue;
    const numeric = token.replace(/[(),]/g, '');
    if (/^20\d{2}$/.test(numeric)) continue;
    if (/^\d{1,2}$/.test(numeric)) continue;
    values.push(token);
    if (values.length >= 5) break;
  }
  return values;
}

function extractAnnualFacts(chunk: EvidenceChunk, sourceDate?: DateInfo): FinancialFact[] {
  const text = normalizeText(chunk.text);
  const years = extractAnnualYears(`${chunk.title} ${text}`);
  if (years.length === 0) return [];

  const facts: FinancialFact[] = [];
  const sourceDateValue = sourceDate?.source !== 'unknown' ? sourceDate?.date : undefined;

  for (const rule of ANNUAL_ROW_RULES) {
    const candidates = rowSlices(text, rule);
    if (candidates.length === 0) continue;
    const row =
      candidates.find((candidate) => extractAnnualValues(candidate, rule.valueKind).length >= Math.min(2, years.length)) ??
      candidates[0];
    const rawValues = extractAnnualValues(row, rule.valueKind);
    if (rawValues.length === 0) continue;

    years.slice(0, rawValues.length).forEach((year, idx) => {
      const raw = rawValues[idx];
      const scale = /(billion|million)/i.exec(raw)?.[1];
      facts.push({
        category: 'annual_financials',
        period: `FY${year.slice(-2)}`,
        metric: rule.metric,
        label: rule.label,
        basis: rule.basis,
        value:
          rule.valueKind === 'pct'
            ? raw
            : formatMoneyAuto(raw.replace(/\s*(?:billion|million)$/i, ''), scale, text),
        unit: rule.valueKind === 'pct' ? '%' : 'USD',
        evidenceId: chunk.evidenceId,
        tier: chunk.tier,
        sourceTitle: chunk.title,
        sourceDate: sourceDateValue,
        sourceDateKind: sourceDate?.source,
      });
    });
  }

  return facts;
}

function isSegmentOnlyGrossMarginContext(text: string): boolean {
  return (
    /Quarterly Business Unit|Business Unit Financial Results|segment results|segment margin/i.test(text) &&
    !/Non-GAAP gross margin|Consolidated Financial Results|Fiscal Q\d[\s\S]{0,80}highlights|Business Outlook/i.test(text)
  );
}

function makeMarketFact(
  chunk: EvidenceChunk,
  pattern: MarketPattern,
  match: RegExpExecArray,
  sourceDate?: DateInfo,
): MarketFact {
  const valueIdx = pattern.valueGroup ?? 1;
  const rawValue = match[valueIdx];
  const rawScale = match[valueIdx + 1];
  const value =
    pattern.unit === 'USD'
      ? formatLargeMoney(rawValue, rawScale)
      : pattern.unit === 'x'
        ? rawValue.replace(/,/g, '')
        : `$${rawValue.replace(/,/g, '')}`;

  return {
    metric: pattern.metric,
    label: pattern.label,
    value,
    unit: pattern.unit,
    asOfDate: inferAsOfDate(chunk.text) ?? (sourceDate?.source !== 'unknown' ? sourceDate?.date : undefined),
    sourceDate: sourceDate?.source !== 'unknown' ? sourceDate?.date : undefined,
    sourceDateKind: sourceDate?.source,
    evidenceId: chunk.evidenceId,
    tier: chunk.tier,
    sourceTitle: chunk.title,
  };
}

function extractMarketFacts(chunk: EvidenceChunk, sourceDate?: DateInfo): MarketFact[] {
  const text = normalizeText(`${chunk.title} ${chunk.text}`);
  if (!/stock price|share price|closing price|market cap|P\/?E|price target|52-week|52 week|股价|收盘价|市值|市盈率|目标价|52周/i.test(text)) {
    return [];
  }

  const facts: MarketFact[] = [];
  const seen = new Set<string>();
  for (const pattern of MARKET_PATTERNS) {
    const match = pattern.pattern.exec(text);
    if (!match) continue;
    const fact = makeMarketFact(chunk, pattern, match, sourceDate);
    const key = [fact.metric, fact.value, fact.asOfDate ?? '', fact.evidenceId].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    facts.push(fact);
  }
  return facts;
}

function factKey(fact: FinancialFact): string {
  return [fact.category, fact.period, fact.metric, fact.basis ?? '', fact.segment ?? '', fact.value, fact.evidenceId].join('|');
}

function periodRank(period: string): number {
  const fq = /^FQ([1-4])-(\d{2})$/i.exec(period);
  if (fq) return 2000 + Number.parseInt(fq[2], 10) * 10 + Number.parseInt(fq[1], 10);
  const fy = /^FY(\d{2})$/i.exec(period);
  if (fy) return 1000 + Number.parseInt(fy[1], 10) * 10;
  return 0;
}

function detectLedgerWarnings(facts: FinancialFact[], marketFacts: MarketFact[]): string[] {
  const warnings: string[] = [];
  const byPeriod = new Map<string, FinancialFact[]>();
  for (const fact of facts) {
    const list = byPeriod.get(fact.period) ?? [];
    list.push(fact);
    byPeriod.set(fact.period, list);
  }

  for (const [period, periodFacts] of byPeriod) {
    const revenueWithBasis = periodFacts.find((f) => f.metric === 'revenue' && (f.basis === 'GAAP' || f.basis === 'Non-GAAP'));
    if (revenueWithBasis) {
      warnings.push(`${period}: Revenue/net sales should not carry GAAP or Non-GAAP basis.`);
    }

    const ocf = parseBillion(periodFacts.find((f) => f.metric === 'operating_cash_flow')?.value);
    const fcf = parseBillion(periodFacts.find((f) => f.metric === 'free_cash_flow')?.value);
    const capex = parseBillion(periodFacts.find((f) => f.metric === 'capital_expenditures')?.value);
    if (ocf !== null && fcf !== null && capex !== null && Math.abs((ocf - fcf) - capex) > 0.2) {
      warnings.push(`${period}: OCF - FCF does not equal CapEx in extracted ledger; verify official wording before writing.`);
    }

    if (/^FY\d{2}$/i.test(period)) {
      const hasRevenue = periodFacts.some((f) => f.metric === 'revenue');
      const hasGaapNetIncome = periodFacts.some((f) => f.metric === 'gaap_net_income');
      if (hasRevenue && !hasGaapNetIncome) {
        warnings.push(`${period}: Annual revenue was extracted but GAAP net income is missing; do not leave the report table blank if the official annual statement is available. Supplement official annual evidence or mark only that specific field as not covered.`);
      }
    }
  }

  const marketWithoutDate = marketFacts.filter((f) => !f.asOfDate);
  if (marketWithoutDate.length > 0) {
    warnings.push(
      `Valuation: ${marketWithoutDate.length} market/valuation facts lack an as-of/source date; avoid mixing precise price, market cap, 52-week high, and multiples unless the report normalizes them to one date.`,
    );
  }
  if (marketFacts.length > 0 && marketFacts.every((f) => f.tier === 'C')) {
    warnings.push(
      'Valuation: market/valuation facts are only C-tier platform/media data; write ranges and source/date differences, not a precise deterministic valuation conclusion.',
    );
  }

  return warnings;
}

function parseBillion(value: string | undefined): number | null {
  if (!value) return null;
  const match = /\$([\d,.]+)B/i.exec(value);
  if (!match) return null;
  const n = Number.parseFloat(match[1].replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

// 把展示值归一成可比较的数值：USD → 百万美元，% → 百分点，USD/share → 美元。
export function parseFactAmount(value: string | undefined, unit: string): number | undefined {
  // 个别抽取路径可能产生空 value（正则 group 未命中），这类 fact 不参与数值比较。
  if (typeof value !== 'string') return undefined;
  const v = value.trim();
  if (unit === 'USD') {
    const m = /^\$?\s*(-?[\d,.]+)\s*(T|B|M|trillion|billion|million)?$/i.exec(v);
    if (!m) return undefined;
    const n = Number.parseFloat(m[1].replace(/,/g, ''));
    if (!Number.isFinite(n)) return undefined;
    const scale = (m[2] ?? 'B').charAt(0).toUpperCase();
    return scale === 'T' ? n * 1e6 : scale === 'B' ? n * 1e3 : n;
  }
  const n = Number.parseFloat(v.replace(/[$,%x\s]/gi, ''));
  return Number.isFinite(n) ? n : undefined;
}

// 数值容差：官方新闻稿正文与财务表之间的四舍五入差异不算冲突。
function amountsAgree(a: number, b: number, unit: string): boolean {
  const diff = Math.abs(a - b);
  if (unit === '%') return diff <= 0.5;
  if (unit === 'USD/share') return diff <= 0.02;
  if (unit === 'USD') return diff <= Math.max(50, Math.abs(a) * 0.015);
  return diff <= Math.abs(a) * 0.01;
}

// 官方来源优先级：SEC 定期报告 > 官方业绩稿/8-K > 其他 A 级官方资料。
function sourcePrecedence(fact: FinancialFact): number {
  const title = fact.sourceTitle;
  if (/10-K|10-Q|20-F|6-K|annual report|quarterly report/i.test(title)) return 3;
  if (/8-K|press release|earnings release|announces|reports\b/i.test(title)) return 2;
  return 1;
}

function describeSourceKind(fact: FinancialFact): string {
  const rank = sourcePrecedence(fact);
  return rank === 3 ? 'SEC periodic report' : rank === 2 ? 'official earnings release' : 'official source';
}

function identityKey(fact: FinancialFact): string {
  return [fact.category, fact.period, fact.metric, fact.basis ?? '', fact.segment ?? '', fact.unit].join('|');
}

function pickBestFact(facts: FinancialFact[]): FinancialFact {
  return [...facts].sort((a, b) => {
    const prec = sourcePrecedence(b) - sourcePrecedence(a);
    if (prec !== 0) return prec;
    const dated = Number(Boolean(b.periodEndDate)) - Number(Boolean(a.periodEndDate));
    if (dated !== 0) return dated;
    return 0;
  })[0];
}

// 物理上不可能的值不入 ledger：负营收、超出 (-50%, 98%) 的毛利率通常是
// 表格错位、percent-of-total 或括号负号误读。净利润/现金流可以为负，不在此限。
function isPlausibleFact(fact: FinancialFact): boolean {
  if (fact.amount === undefined) return true;
  const isRevenueMetric =
    fact.metric === 'revenue' || fact.metric === 'guidance_revenue' || fact.metric === 'segment_revenue';
  if (isRevenueMetric && fact.amount <= 0) return false;
  if (fact.unit === '%' && (fact.amount >= 98 || fact.amount < -50)) return false;
  return true;
}

function resolveFactConflicts(facts: FinancialFact[]): {
  resolved: FinancialFact[];
  conflicts: LedgerConflict[];
  warnings: string[];
} {
  const groups = new Map<string, FinancialFact[]>();
  for (const fact of facts) {
    const key = identityKey(fact);
    const list = groups.get(key) ?? [];
    list.push(fact);
    groups.set(key, list);
  }

  const keep = new Set<FinancialFact>();
  const conflicts: LedgerConflict[] = [];
  const warnings: string[] = [];

  for (const group of groups.values()) {
    if (group.length === 1) {
      keep.add(group[0]);
      continue;
    }

    // 无法数值化的保留原样（无从比较，交给下游 sanity 检查兜底）。
    const parseable = group.filter((f) => f.amount !== undefined);
    for (const fact of group.filter((f) => f.amount === undefined)) keep.add(fact);
    if (parseable.length === 0) continue;
    if (parseable.length === 1) {
      keep.add(parseable[0]);
      continue;
    }

    const allAgree = parseable.every((f) => amountsAgree(f.amount as number, parseable[0].amount as number, f.unit));
    if (allAgree) {
      keep.add(pickBestFact(parseable));
      continue;
    }

    const maxPrecedence = Math.max(...parseable.map(sourcePrecedence));
    const top = parseable.filter((f) => sourcePrecedence(f) === maxPrecedence);
    const lower = parseable.filter((f) => sourcePrecedence(f) < maxPrecedence);
    const topAgrees = top.every((f) => amountsAgree(f.amount as number, top[0].amount as number, f.unit));
    if (topAgrees && lower.length > 0) {
      const best = pickBestFact(top);
      keep.add(best);
      warnings.push(
        `${best.period} ${best.label}: lower-precedence official sources gave different values (${lower
          .map((f) => `${f.value} ${f.unit}`)
          .join(', ')}); kept ${best.value} ${best.unit} from ${describeSourceKind(best)} [${best.evidenceId}].`,
      );
      continue;
    }

    const sample = parseable[0];
    conflicts.push({
      period: sample.period,
      metric: sample.metric,
      label: sample.label,
      basis: sample.basis,
      segment: sample.segment,
      candidates: parseable.map((f) => ({
        value: f.value,
        unit: f.unit,
        evidenceId: f.evidenceId,
        tier: f.tier,
        sourceTitle: f.sourceTitle,
      })),
    });
    warnings.push(
      `${sample.period} ${sample.label}: equal-precedence official sources conflict (${parseable
        .map((f) => `${f.value} ${f.unit} [${f.evidenceId}]`)
        .join(' vs ')}); values removed from ledger. The report must state the conflict and must not use either number.`,
    );
  }

  return { resolved: facts.filter((f) => keep.has(f)), conflicts, warnings };
}

const LEDGER_KEYWORDS =
  /revenue|net sales|net income|EPS|gross margin|cash flow|capital expenditures|Business Outlook|guidance|segment|business unit/i;

// 只有 A 级官方资料且含财务关键词的 chunk 才参与事实抽取（LLM 抽取与正则抽取同一门槛）。
export function isLedgerEligibleChunk(chunk: EvidenceChunk): boolean {
  return chunk.tier === 'A' && LEDGER_KEYWORDS.test(normalizeText(chunk.text));
}

// 单 chunk 的正则抽取：年度表行 + 句式模式 + 分部。LLM 抽取失败时按 chunk 回退到这里。
export function extractRegexFactsForChunk(chunk: EvidenceChunk, sourceDate?: DateInfo): FinancialFact[] {
  if (!isLedgerEligibleChunk(chunk)) return [];
  const text = normalizeText(chunk.text);
  const facts: FinancialFact[] = [...extractAnnualFacts(chunk, sourceDate)];

  for (const pattern of FACT_PATTERNS) {
    if (pattern.metric === 'gross_margin' && isSegmentOnlyGrossMarginContext(text)) continue;
    const match = pattern.pattern.exec(text);
    if (!match) continue;
    facts.push(makeFact(chunk, pattern, match, text, sourceDate));
  }

  facts.push(...extractSegmentFacts(chunk, sourceDate), ...extractSegmentMarginFacts(chunk, sourceDate));
  return facts;
}

export function collectMarketFacts(
  chunks: EvidenceChunk[],
  sourceDates: Map<number, DateInfo> = new Map(),
): MarketFact[] {
  const marketFacts: MarketFact[] = [];
  const seenMarket = new Set<string>();
  for (const chunk of chunks) {
    for (const fact of extractMarketFacts(chunk, sourceDates.get(chunk.sourceIndex))) {
      const key = [fact.metric, fact.value, fact.asOfDate ?? '', fact.evidenceId].join('|');
      if (seenMarket.has(key)) continue;
      seenMarket.add(key);
      marketFacts.push(fact);
    }
  }
  return marketFacts;
}

// 装配管线：去重 → 归一数值 → 合理性闸门 → 冲突裁决 → warnings。
// 事实来源无关（正则或 LLM 抽取都走这里），是 ledger 唯一的出口。
export function assembleLedger(
  rawFacts: FinancialFact[],
  marketFacts: MarketFact[],
  extraWarnings: string[] = [],
): FinancialFactLedger {
  const seen = new Set<string>();
  const facts = rawFacts.filter((fact) => {
    const key = factKey(fact);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const withAmounts = facts.map((fact) => ({ ...fact, amount: fact.amount ?? parseFactAmount(fact.value, fact.unit) }));
  const plausible = withAmounts.filter(isPlausibleFact);
  const droppedCount = withAmounts.length - plausible.length;
  const { resolved, conflicts, warnings: conflictWarnings } = resolveFactConflicts(plausible);

  const warnings = [...extraWarnings, ...conflictWarnings, ...detectLedgerWarnings(resolved, marketFacts)];
  if (droppedCount > 0) {
    warnings.unshift(
      `Plausibility: dropped ${droppedCount} implausible extracted value(s) (negative revenue or out-of-range margin); they did not enter the ledger.`,
    );
  }

  return {
    facts: resolved,
    marketFacts,
    conflicts,
    warnings,
  };
}

export function buildFinancialFactLedger(
  chunks: EvidenceChunk[],
  sourceDates: Map<number, DateInfo> = new Map(),
): FinancialFactLedger {
  const facts = chunks.flatMap((chunk) => extractRegexFactsForChunk(chunk, sourceDates.get(chunk.sourceIndex)));
  return assembleLedger(facts, collectMarketFacts(chunks, sourceDates));
}

function metricValue(facts: FinancialFact[], metric: FinancialMetric, basis?: FinancialFact['basis']): string {
  const fact = facts.find((f) => f.metric === metric && (!basis || f.basis === basis));
  return fact ? `${fact.value} ${fact.unit}` : 'not covered';
}

function metricValueWithFallback(
  facts: FinancialFact[],
  metric: FinancialMetric,
  bases: Array<FinancialFact['basis'] | undefined>,
): string {
  for (const basis of bases) {
    const value = metricValue(facts, metric, basis);
    if (value !== 'not covered') return value;
  }
  return 'not covered';
}

const MONTH_TO_NUMBER: Record<string, string> = {
  january: '01',
  jan: '01',
  february: '02',
  feb: '02',
  march: '03',
  mar: '03',
  april: '04',
  apr: '04',
  may: '05',
  june: '06',
  jun: '06',
  july: '07',
  jul: '07',
  august: '08',
  aug: '08',
  september: '09',
  sept: '09',
  sep: '09',
  october: '10',
  oct: '10',
  november: '11',
  nov: '11',
  december: '12',
  dec: '12',
};

function formatDateForMatrix(date: string | undefined): string {
  if (!date) return 'not covered';
  const iso = /^(20\d{2})-(\d{1,2})-(\d{1,2})$/.exec(date);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;

  const english = /^([A-Za-z]+)\s+(\d{1,2}),\s+(20\d{2})$/.exec(date.trim());
  if (english) {
    const month = MONTH_TO_NUMBER[english[1].toLowerCase()];
    if (month) return `${english[3]}-${month}-${english[2].padStart(2, '0')}`;
  }

  return date;
}

function groupedPeriods(facts: FinancialFact[], pattern: RegExp): string[] {
  return [...new Set(facts.filter((f) => pattern.test(f.period)).map((f) => f.period))].sort(
    (a, b) => periodRank(b) - periodRank(a),
  );
}

function latestQuarter(facts: FinancialFact[]): string | undefined {
  return groupedPeriods(
    facts.filter((f) => f.category === 'quarterly_latest_earnings'),
    /^FQ\d-\d{2}$/i,
  )[0];
}

function formatValidationMatrix(ledger: FinancialFactLedger): string {
  const parts: string[] = [];
  const latest = latestQuarter(ledger.facts);

  if (latest) {
    const latestFacts = ledger.facts.filter((f) => f.period === latest && f.category === 'quarterly_latest_earnings');
    // 指引可能标注被指引的下一季（如 FQ3 财报里的 FQ4 指引），也可能因旧材料带过期期间；
    // 只有期间不早于最新财季的指引才算「当前指引」。
    const guidanceFacts = ledger.facts.filter(
      (f) => f.category === 'guidance' && periodRank(f.period) >= periodRank(latest),
    );
    const representative = latestFacts.find((f) => f.periodEndDate || f.sourceDate);
    const periodEnd = formatDateForMatrix(representative?.periodEndDate);
    const sourceDate = formatDateForMatrix(representative?.sourceDate);
    parts.push(`## Ledger Validation Matrix

Latest earnings lock:
- Latest quarter in official ledger: ${latest}
- Period ended date: ${periodEnd}
- Source/release date: ${sourceDate}
- Writing rule: use "截至/period ended" only for the period ended date; use "发布于/source date" for source/release date.`);

    const latestRows = [
      ['Revenue', metricValue(latestFacts, 'revenue')],
      ['GAAP net income', metricValue(latestFacts, 'gaap_net_income', 'GAAP')],
      ['GAAP EPS', metricValue(latestFacts, 'gaap_eps', 'GAAP')],
      ['Non-GAAP net income', metricValue(latestFacts, 'non_gaap_net_income', 'Non-GAAP')],
      ['Non-GAAP EPS', metricValue(latestFacts, 'non_gaap_eps', 'Non-GAAP')],
      ['GAAP gross margin', metricValue(latestFacts, 'gross_margin', 'GAAP')],
      ['Non-GAAP gross margin', metricValue(latestFacts, 'gross_margin', 'Non-GAAP')],
      ['Gross margin (other official basis)', metricValue(latestFacts, 'gross_margin', 'Consolidated')],
      ['Operating cash flow', metricValue(latestFacts, 'operating_cash_flow')],
      ['Free cash flow', metricValue(latestFacts, 'free_cash_flow')],
      ['CapEx / net capital expenditures', metricValue(latestFacts, 'capital_expenditures')],
    ]
      .map((row) => `| ${row[0]} | ${row[1]} |`)
      .join('\n');

    parts.push(`Latest quarter required fields:
| Field | Ledger value |
|---|---:|
${latestRows}`);

    const guidanceRows = [
      ['Guidance revenue', metricValue(guidanceFacts, 'guidance_revenue', 'Guidance')],
      ['Guidance EPS', metricValue(guidanceFacts, 'guidance_eps', 'Guidance')],
      ['Guidance GAAP gross margin', metricValue(guidanceFacts, 'guidance_margin', 'GAAP Guidance')],
      ['Guidance Non-GAAP gross margin', metricValue(guidanceFacts, 'guidance_margin', 'Non-GAAP Guidance')],
      ['Guidance margin (other official basis)', metricValue(guidanceFacts, 'guidance_margin', 'Guidance')],
    ]
      .map((row) => `| ${row[0]} | ${row[1]} |`)
      .join('\n');

    parts.push(`Guidance facts (separate category):
| Field | Ledger value |
|---|---:|
${guidanceRows}

Guidance rule: do not compare a quarter's actuals to a guidance unless the guidance was explicitly for that same quarter. Do not mix FQ1/FQ2 guidance when discussing FQ3.`);
  }

  const annualFactsOnly = ledger.facts.filter((f) => f.category === 'annual_financials');
  const annualPeriods = groupedPeriods(annualFactsOnly, /^FY\d{2}$/i).slice(0, 5);
  if (annualPeriods.length > 0) {
    const annualRows = annualPeriods
      .map((period) => {
        const facts = annualFactsOnly.filter((f) => f.period === period);
        return `| ${period} | ${metricValue(facts, 'revenue')} | ${metricValue(facts, 'gaap_net_income', 'GAAP')} | ${metricValue(facts, 'non_gaap_net_income', 'Non-GAAP')} | ${metricValueWithFallback(facts, 'gross_margin', ['GAAP', 'Non-GAAP', 'Consolidated', undefined])} | ${metricValue(facts, 'operating_cash_flow')} |`;
      })
      .join('\n');

    parts.push(`Annual financial coverage:
| Fiscal year | Revenue | GAAP net income | Non-GAAP net income | Gross margin | Operating cash flow |
|---|---:|---:|---:|---:|---:|
${annualRows}

Annual table rule: if a cell is "not covered", do not invent it. If revenue is covered but GAAP net income is not covered, supplement the official annual statement before leaving the row blank.`);
  }

  const latestSegmentFacts = latest
    ? ledger.facts.filter((f) => f.period === latest && f.category === 'segment_revenue')
    : ledger.facts.filter((f) => f.category === 'segment_revenue');
  if (latestSegmentFacts.length > 0) {
    const segmentRows = latestSegmentFacts
      .slice(0, 24)
      .map((fact) => `| ${fact.period} | ${fact.segment ?? 'segment'} | ${fact.label} | ${fact.value} ${fact.unit} | [${fact.evidenceId}·${fact.tier}] |`)
      .join('\n');
    parts.push(`Segment facts:
| Period | Segment | Metric | Value | Evidence |
|---|---|---|---:|---|
${segmentRows}

Segment rule: segment revenue/margins cannot be used as consolidated revenue/gross margin.`);
  }

  if (ledger.marketFacts.length > 0) {
    const marketRows = ledger.marketFacts
      .slice(0, 20)
      .map((fact) => `| ${fact.label} | ${fact.value} ${fact.unit} | ${fact.asOfDate ?? 'date not covered'} | [${fact.evidenceId}·${fact.tier}] |`)
      .join('\n');
    parts.push(`Market/valuation date ledger:
| Metric | Value | As-of/source date | Evidence |
|---|---:|---|---|
${marketRows}

Valuation rule: normalize stock price, market cap, 52-week high/low, and valuation multiples to one clearly stated date; if dates differ, explain the difference instead of mixing precise values.`);
    const onlyC = ledger.marketFacts.every((fact) => fact.tier === 'C');
    if (onlyC) {
      parts.push(
        'Market data quality rule: valuation facts are only C-tier in this run, so the report should keep price/market-cap/PE as approximate ranges with source/date caveats, not precise point estimates or firm valuation conclusions.',
      );
    }
  }

  return parts.join('\n\n');
}

// ============ 占位符渲染支持 ============
// 每条 fact 有确定性 ID（metric@period[@basis][@segment]），模型在报告里写 {{fact:ID}}，
// 渲染层替换为数值+citation。ID 由 fact 身份决定，与抽取方式无关。

function factReferenceIdBase(fact: FinancialFact): string {
  const parts = [fact.metric, fact.period];
  if (fact.basis) parts.push(fact.basis.toLowerCase().replace(/\s+/g, '-'));
  if (fact.segment) {
    parts.push(
      fact.segment
        .toLowerCase()
        .replace(/[^a-z0-9一-鿿]+/gi, '-')
        .replace(/^-+|-+$/g, ''),
    );
  }
  return parts.join('@');
}

export type FactIndex = {
  byId: Map<string, FinancialFact>;
  idOf: Map<FinancialFact, string>;
};

export function buildFactIndex(ledger: FinancialFactLedger): FactIndex {
  const byId = new Map<string, FinancialFact>();
  const idOf = new Map<FinancialFact, string>();
  for (const fact of ledger.facts) {
    const base = factReferenceIdBase(fact);
    let id = base;
    let n = 2;
    while (byId.has(id)) id = `${base}~${n++}`;
    byId.set(id, fact);
    idOf.set(fact, id);
  }
  return { byId, idOf };
}

// 占位符替换后的展示值：USD 的 value 已含 $ 前缀，% 和每股值补单位
export function renderFactValue(fact: FinancialFact): string {
  if (fact.unit === '%') return `${fact.value}%`;
  if (fact.unit === 'USD/share') return `$${fact.value}`;
  return fact.value;
}

function formatConflictSection(conflicts: LedgerConflict[]): string {
  if (conflicts.length === 0) return '';

  const rows = conflicts
    .map((conflict) => {
      const basis = conflict.basis ? ` (${conflict.basis})` : '';
      const segment = conflict.segment ? ` / ${conflict.segment}` : '';
      const values = conflict.candidates.map((c) => `${c.value} ${c.unit}`).join(' vs ');
      const evidence = conflict.candidates.map((c) => `[${c.evidenceId}·${c.tier}]`).join(' vs ');
      return `| ${conflict.period} | ${conflict.label}${basis}${segment} | ${values} | ${evidence} |`;
    })
    .join('\n');

  return `

## Unresolved official-source conflicts (values removed from ledger)
| Period | Metric | Conflicting values | Evidence |
|---|---|---|---|
${rows}

Conflict rule: equal-precedence official sources disagree on these fields. The report must state that official data conflicts here and must NOT present any of the conflicting numbers as fact.`;
}

export function formatFinancialFactLedgerForPrompt(ledger: FinancialFactLedger): string {
  if (ledger.facts.length === 0 && ledger.marketFacts.length === 0 && ledger.conflicts.length === 0) return '';

  const { idOf } = buildFactIndex(ledger);
  const rows = ledger.facts
    .slice(0, 80)
    .map((fact) => {
      const basis = fact.basis ? ` (${fact.basis})` : '';
      const segment = fact.segment ? ` / ${fact.segment}` : '';
      return `| ${fact.category} | ${fact.period} | ${fact.label}${basis}${segment} | ${fact.value} ${fact.unit} | \`{{fact:${idOf.get(fact)}}}\` | ${fact.periodEndDate ?? ''} | ${fact.sourceDate ?? ''} | [${fact.evidenceId}·${fact.tier}] |`;
    })
    .join('\n');
  const warnings = ledger.warnings.length > 0
    ? `\n\nLedger warnings:\n${ledger.warnings.map((w) => `- ${w}`).join('\n')}`
    : '';
  const validation = formatValidationMatrix(ledger);

  return `# Financial Fact Ledger (official evidence only)

Use this ledger as the controlling table for financial numbers. If the narrative evidence and ledger conflict, use the ledger value or explicitly say the official evidence is insufficient. Do not invent missing annual or quarterly values. Market/valuation rows are date-control facts, not official financial statement facts.

Placeholder rule (must follow):
- 正文和表格里写 ledger 覆盖的财务数字时，必须原样输出下表 Fact ID 列的占位符（如 \`{{fact:revenue@FQ3-26@consolidated}}\`），渲染层会自动替换为官方数值并自动附带 citation。
- 占位符后面不要再手写数字、单位或 citation。
- Value 列仅供你理解量级与趋势（如判断同比方向），禁止把 Value 手抄进正文。
- ledger 未覆盖的字段照旧写「未列示」；冲突表里的字段照旧写「官方数据冲突」，都不要用占位符。
- 非财务数字（日期、百分比排名等）和 C 级来源的估值数据不用占位符，按原有 citation 规则手写。

| Category | Period | Metric | Value | Fact ID | Period ended | Source date | Evidence |
|---|---|---|---:|---|---|---|---|
${rows || '| not covered | not covered | not covered | not covered | | | | |'}
${formatConflictSection(ledger.conflicts)}

${validation}${warnings}`;
}
