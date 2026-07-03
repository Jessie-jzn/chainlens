// 业绩 evidence 覆盖率检测：生成前判断 latest-earnings 是否含 consolidated 关键字段。
// 目标：避免只有 Retained Earnings / Balance Sheet 却让 LLM 写「资料未提取」。

import type { EvidenceChunk } from './evidence';
import { isLikelyBalanceSheetWindow, scoreFinancialWindow } from './official-content';

export type EarningsCoverageField =
  | 'revenue'
  | 'gaap_net_income'
  | 'non_gaap_eps'
  | 'gross_margin'
  | 'operating_cash_flow'
  | 'adjusted_fcf'
  | 'outlook_revenue'
  | 'outlook_eps'
  | 'business_segments';

const FIELD_PATTERNS: Record<EarningsCoverageField, RegExp> = {
  revenue: /(?:net sales were|revenue of|net sales of)\s+\$?[\d,.]+\s*billion/i,
  gaap_net_income: /gaap net income[^.\n]{0,120}?\$[\d,.]+\s*billion/i,
  non_gaap_eps:
    /non-gaap net income[^.\n]{0,160}?\$[\d,.]+\s*(?:per|per diluted share)|non-gaap eps[^.\n]{0,40}?\$?[\d.]+/i,
  gross_margin: /non-gaap gross margin[^.\n]{0,60}?\d+(?:\.\d+)?%/i,
  operating_cash_flow: /operating cash flow[^.\n]{0,80}?\$[\d,.]+\s*billion/i,
  adjusted_fcf: /adjusted free cash flow[^.\n]{0,80}?\$[\d,.]+\s*billion/i,
  outlook_revenue:
    /business outlook[^.\n]{0,200}?net sales[^.\n]{0,80}?(?:\$[\d,.]+\s*billion|plus or minus|\u00B1)/i,
  outlook_eps:
    /business outlook[^.\n]{0,300}?(?:non-gaap eps|gaap eps|diluted earnings per share)[^.\n]{0,80}?(?:\$[\d.]+|plus or minus|\u00B1)/i,
  business_segments:
    /(?:quarterly business unit|CMBU|CDBU|MCBU|AEBU)[^.\n]{0,120}?\$[\d,.]+\s*billion/i,
};

const BALANCE_SHEET_ONLY =
  /retained earnings|common stock|treasury stock|additional paid-in capital|stockholders'? equity|total assets|total liabilities/i;

const INCOME_STATEMENT_SIGNAL =
  /net sales were|revenue of|gaap net income|non-gaap net income|operating cash flow|business outlook|diluted earnings per share/i;

export function isHighValueEarningsChunk(chunk: EvidenceChunk): boolean {
  if (isLikelyBalanceSheetWindow(chunk.text)) return false;
  return scoreFinancialWindow(chunk.text) >= 4;
}

export type EarningsCoverageReport = {
  covered: EarningsCoverageField[];
  missing: EarningsCoverageField[];
  coverageRatio: number;
  balanceSheetOnly: boolean;
  hasAnyIncomeStatement: boolean;
};

const REQUIRED_FIELDS: EarningsCoverageField[] = [
  'revenue',
  'gaap_net_income',
  'non_gaap_eps',
  'gross_margin',
  'outlook_revenue',
  'outlook_eps',
];

export function assessEarningsEvidenceCoverage(
  chunks: EvidenceChunk[],
): EarningsCoverageReport {
  const blob = chunks.map((c) => c.text).join('\n');
  const covered: EarningsCoverageField[] = [];
  const missing: EarningsCoverageField[] = [];

  for (const [field, pattern] of Object.entries(FIELD_PATTERNS) as Array<
    [EarningsCoverageField, RegExp]
  >) {
    if (pattern.test(blob)) covered.push(field);
    else missing.push(field);
  }

  const balanceSheetOnly =
    chunks.length > 0 &&
    chunks.every((c) => isLikelyBalanceSheetWindow(c.text) || scoreFinancialWindow(c.text) < 3);

  const hasAnyIncomeStatement = INCOME_STATEMENT_SIGNAL.test(blob);

  const requiredCovered = REQUIRED_FIELDS.filter((f) => covered.includes(f)).length;
  const coverageRatio = requiredCovered / REQUIRED_FIELDS.length;

  return {
    covered,
    missing: REQUIRED_FIELDS.filter((f) => !covered.includes(f)),
    coverageRatio,
    balanceSheetOnly,
    hasAnyIncomeStatement,
  };
}

export function formatEarningsCoverageWarning(report: EarningsCoverageReport): string | null {
  if (report.coverageRatio >= 0.67 && report.hasAnyIncomeStatement && !report.balanceSheetOnly) {
    return null;
  }

  const missingLabels: Record<EarningsCoverageField, string> = {
    revenue: '单季营收(Revenue/net sales)',
    gaap_net_income: 'GAAP 净利润',
    non_gaap_eps: 'Non-GAAP EPS',
    gross_margin: 'Non-GAAP 毛利率',
    operating_cash_flow: '经营现金流',
    adjusted_fcf: '调整后自由现金流',
    outlook_revenue: 'FQ4 营收指引',
    outlook_eps: 'FQ4 EPS 指引',
    business_segments: '四分部收入',
  };

  const missingText =
    report.missing.length > 0
      ? report.missing.map((f) => missingLabels[f]).join('、')
      : 'consolidated 利润表关键字段';

  if (report.balanceSheetOnly) {
    return (
      `【证据覆盖率告警】latest-earnings 资料疑似只有资产负债表/股东权益项(Retained Earnings 等)，` +
      `缺少业绩新闻稿 consolidated 字段(${missingText})。` +
      `禁止写「资料未提取」或把 FQ2 标为最新财报；必须优先引用 IR earnings release / 8-K 中的 Revenue、EPS、Business Outlook。`
    );
  }

  return (
    `【证据覆盖率告警】latest-earnings consolidated 字段覆盖不足(约 ${Math.round(report.coverageRatio * 100)}%)，` +
    `缺失: ${missingText}。禁止写「等待发布 FQ3」或「FQ4 指引缺失」；若 A 级 IR 来源已在资料中，必须从 Revenue/highlights/Business Outlook 块提取。`
  );
}
