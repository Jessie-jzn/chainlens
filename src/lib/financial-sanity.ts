// 报告生成后的财务量级 sanity check（纯规则，不调用 LLM）。
// 主要拦截 Billion/Million 混淆、EPS 误当营收、单季营收/CapEx 离谱等常见错误。

import type { VerificationIssue, VerificationResult } from './verifier';
import { parseFactAmount } from './financial-ledger';
import type { FinancialFact, FinancialFactLedger, FinancialMetric } from './financial-ledger';

type MagnitudeRule = {
  id: string;
  pattern: RegExp;
  parseValue: (match: RegExpMatchArray) => number | null;
  maxAllowed: number;
  severity: VerificationIssue['severity'];
  reason: (value: number) => string;
};

// 十亿美元 → 中文「亿美元」换算后的数值
function parseUsdYiFromMatch(raw: string): number | null {
  const n = parseFloat(raw.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

const MAGNITUDE_RULES: MagnitudeRule[] = [
  {
    id: 'earnings-context-large-revenue',
    pattern:
      /(?:Q[1-4]|FQ[1-4]|第[一二三四1-4]财?季|第三财季|第四财季)[^。\n]{0,100}?(\d{2,4}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 2000,
    severity: 'high',
    reason: (v) =>
      `财季上下文中出现 ${v} 亿美元，请确认指标名、单位与 ledger/官方证据一致，避免把 EPS/目标价/市值误作营收`,
  },
  {
    id: 'bare-large-revenue-yi',
    pattern: /(?:营收|收入|net sales|revenue)\s*(?:为|约|达)?\s*([3-9]\d{2,3})(?:\.\d+)?\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 2000,
    severity: 'high',
    reason: (v) =>
      `${v} 亿美元营收需要回到 ledger/官方证据核对期间与单位，避免 billion/million 或小数点误读`,
  },
  {
    id: 'quarterly-revenue-usd',
    pattern:
      /(?:单季度|季度|Q[1-4]|FQ[1-4]|第三?季度|第四?季度)[^。\n]{0,40}?(?:营收|收入|net sales|revenue)[^。\n]{0,30}?(\d{2,4}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 2000,
    severity: 'high',
    reason: (v) =>
      `单季度营收 ${v} 亿美元需核对 ledger 中最新财季的 consolidated revenue，避免把 EPS/分部收入/其他指标误当营收`,
  },
  {
    id: 'quarterly-revenue-guidance-usd',
    pattern:
      /(?:下季度|下一季度|Q[1-4]|FQ[1-4]|fourth quarter|guidance|指引)[^。\n]{0,50}?(?:营收|收入|net sales|revenue)[^。\n]{0,30}?(\d{2,4}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 2000,
    severity: 'high',
    reason: (v) =>
      `季度营收指引 ${v} 亿美元量级异常，请核对原文是 billion 还是 million，以及是否为 EPS/股价等其他指标`,
  },
  {
    id: 'annual-capex-usd',
    pattern:
      /(?:CapEx|CAPEX|资本开支|资本支出)[^。\n]{0,30}?(\d{2,4}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 1000,
    severity: 'high',
    reason: (v) =>
      `CapEx ${v} 亿美元需要核对期间(单季/年度)、官方项目名和单位，避免把 OCF/FCF 差额或市值误作资本开支`,
  },
  {
    id: 'annual-revenue-usd',
    pattern:
      /(?:全年|年度|FY\s*20\d{2}|fiscal year)[^。\n]{0,40}?(?:营收|收入|net sales|revenue)[^。\n]{0,30}?(\d{3,4}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 10000,
    severity: 'medium',
    reason: (v) =>
      `年度营收 ${v} 亿美元需要核对是否为完整财年、TTM 或单位误读`,
  },
  {
    id: 'outlook-eps-rounding-high',
    pattern:
      /(?:指引|outlook|guidance|下一财季|下季度|FQ[1-4]|fourth quarter)[^。\n]{0,80}?(?:Non-GAAP\s*)?EPS[^。\n]{0,30}?(?:约|达|为|至)?\s*(\d{2,4}(?:\.\d+)?)\s*美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 500,
    severity: 'high',
    reason: (v) =>
      `下一财季 EPS 指引 ${v} 美元需要核对 Business Outlook 的 GAAP/Non-GAAP 口径和区间，勿把媒体约数写成官方值`,
  },
];

const HBM_SHARE_CAUTION_PATTERN =
  /HBM[^。\n]{0,40}?(?:份额|市占率|market share)[^。\n]{0,20}?(?:约|仅|只有)?\s*(\d{1,2})\s*%/gi;

function checkHbmShareCaution(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    HBM_SHARE_CAUTION_PATTERN.lastIndex = 0;
    const match = HBM_SHARE_CAUTION_PATTERN.exec(sentence);
    if (!match) continue;

    const pct = parseFloat(match[1]);
    if (!Number.isFinite(pct) || pct > 20) continue;

    issues.push({
      claim: sentence.slice(0, 200),
      severity: 'medium',
      reason: `HBM 份额约 ${pct}% 可能口径/日期偏旧，不宜作为核心投资论点；应优先写产能售罄、长协(SCA)、定价与毛利率`,
      evidence: '规则 hbm-share-caution',
      citedSources: [],
    });
  }

  return issues;
}

// 拦截 consolidated 营收/GAAP 净利润被分部、截图或旧指标误替
function checkConsolidatedEarningsMixups(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (!/FQ[1-4]|最新财报|第三财季|第七/i.test(sentence)) continue;

    const revMatch =
      /(?:营收|revenue|net sales)[^。\n]{0,40}?(\d{3}(?:\.\d+)?)\s*亿美元/i.exec(sentence);
    const gaapMatch =
      /GAAP[^。\n]{0,16}?净利润[^。\n]{0,24}?(\d+(?:\.\d+)?)\s*亿美元/i.exec(sentence);

    if (revMatch && gaapMatch) {
      const rev = parseFloat(revMatch[1]);
      const gaap = parseFloat(gaapMatch[1]);
      if (gaap > rev * 1.1) {
        issues.push({
          claim: sentence.slice(0, 200),
          severity: 'high',
          reason: `GAAP 净利润 ${gaap} 亿美元高于营收 ${rev} 亿美元，可能把 operating income、EPS、旧期或分部指标误作 consolidated GAAP 净利润`,
          evidence: '规则 consolidated-gaap-net-income-over-revenue',
          citedSources: [],
        });
      }
    }

    if (/FQ4|第四财季|指引|outlook/i.test(sentence) && /缺失|未提供|未提及|未提取/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'low',
        reason: '若 ledger/官方 Business Outlook 已覆盖指引，不应写「缺失」；若未覆盖，应明确说是 ledger 未覆盖而不是公司未披露',
        evidence: '规则 fq4-guidance-missing',
        citedSources: [],
      });
    }
  }

  return issues;
}

// 拦截「最新财报」误标为 FQ2 等旧财季（资料中已有更高 FQ 时）
function checkLatestQuarterMislabel(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (!/最新财报|第七节|最新业绩|最近一季财报/i.test(sentence)) continue;
    if (!/FQ2|第二财季|Q2\s*FY/i.test(sentence)) continue;
    if (/较|对比|环比|同比|compared|prior quarter|上一季|前一季度|versus/i.test(sentence)) continue;

    if (
      /最新[^。\n]{0,30}FQ2|FQ2[^。\n]{0,30}最新|最新财报[^。\n]{0,40}FQ2|本节[^。\n]{0,20}FQ2-26/i.test(
        sentence,
      )
    ) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'high',
        reason:
          '最新财报标成了 FQ2/第二财季；应使用本次官方 earnings release 资料中识别到的最高财季，旧季仅用于环比/同比',
        evidence: '规则 latest-earnings-fq2-mislabel',
        citedSources: [],
      });
    }
  }

  return issues;
}

function checkEarningsNarrativeErrors(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (/最新财报|第七节|最新业绩|最近一季财报/i.test(sentence) && /C\s*级|二手财经媒体|财经媒体转述|Robinhood|Public|Motley Fool/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'high',
        reason: '最新财报不能主要来自 C 级财经媒体或交易平台开户/资讯页; 必须使用官方 IR earnings release / SEC 8-K/10-Q 主源',
        evidence: '规则 latest-earnings-c-media-source',
        citedSources: [],
      });
    }

    if (/等待发布|尚未发布|还未公布|即将发布|待发布/i.test(sentence) && /资料中已|已披露|已发布|official|官方/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'high',
        reason: '同一句同时出现已披露/官方与等待发布语义，可能把已发布财报误写为未来事件',
        evidence: '规则 published-earnings-not-future-event',
        citedSources: [],
      });
    }

    if (/资料中未提取|未提取到精确数字|资料未提供/i.test(sentence) && /最新财报|第七节|FQ[1-4]/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'high',
        reason:
          '第七节出现「资料未提取」通常表示 RAG 只召回资产负债表而未送 consolidated 业绩块；应引用 IR earnings release 的 Revenue/EPS/Business Outlook',
        evidence: '规则 earnings-not-extracted-narrative',
        citedSources: [],
      });
    }
  }

  return issues;
}

function checkRevenueBasisErrors(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (/(?:Non-GAAP|non-GAAP)\s*(?:口径|列)?\s*(?:营收|收入|revenue|net sales)|(?:营收|收入|revenue|net sales)\s*(?:\((?:Non-GAAP|non-GAAP)\)|(?:Non-GAAP|non-GAAP)\s*(?:口径|列))/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: "medium",
        reason: "营收/Revenue/net sales 没有 GAAP/Non-GAAP 之分; 应单独列示营收,不要放入 Non-GAAP 口径",
        evidence: "规则 revenue-has-no-non-gaap",
        citedSources: [],
      });
    }
  }

  return issues;
}

function extractYiAmountAfterPattern(sentence: string, pattern: RegExp): number | null {
  const match = pattern.exec(sentence);
  if (!match) return null;
  return parseFloat(match[1].replace(/,/g, ''));
}

function checkCashFlowConsistency(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (!/经营现金流|operating cash flow/i.test(sentence)) continue;
    if (!/自由现金流|free cash flow|FCF/i.test(sentence)) continue;
    if (!/资本开支|CapEx|capital expenditures/i.test(sentence)) continue;

    const ocf = extractYiAmountAfterPattern(
      sentence,
      /(?:经营现金流|operating cash flow)[^。\n]{0,40}?(\d{1,3}(?:\.\d+)?)\s*亿\s*美元/i,
    );
    const fcf = extractYiAmountAfterPattern(
      sentence,
      /(?:调整后自由现金流|自由现金流|adjusted free cash flow|free cash flow|FCF)[^。\n]{0,40}?(\d{1,3}(?:\.\d+)?)\s*亿\s*美元/i,
    );
    const capex = extractYiAmountAfterPattern(
      sentence,
      /(?:净资本开支|资本开支|CapEx|net capital expenditures|capital expenditures)[^。\n]{0,40}?(\d{1,3}(?:\.\d+)?)\s*亿\s*美元/i,
    );

    if (ocf === null || fcf === null || capex === null) continue;
    const implied = Math.round((ocf - fcf) * 100) / 100;
    if (Math.abs(implied - capex) <= 1.5) continue;

    issues.push({
      claim: sentence.slice(0, 200),
      severity: 'high',
      reason: `现金流三项不一致: 经营现金流 ${ocf} - 自由现金流 ${fcf} = ${implied}, 但报告写 CapEx/净资本开支 ${capex}`,
      evidence: '规则 cash-flow-capex-inconsistent',
      citedSources: [],
    });
  }

  return issues;
}

// 毛利率列误填毛利润金额(如 14,873 / 148.73 无 %)
function checkGrossMarginFormatErrors(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (!/毛利率|gross margin/i.test(sentence)) continue;

    const pctMatch = /毛利率[^。\n|]{0,30}?(\d{1,2}(?:\.\d+)?)\s*%/i.exec(sentence);
    if (pctMatch) {
      const pct = parseFloat(pctMatch[1]);
      if (pct > 0 && pct <= 100) continue;
    }

    const largeBare =
      /毛利率[^。\n%|]{0,40}?([\d,]{4,})(?!\s*%)/i.exec(sentence) ??
      /gross margin[^.\n%|]{0,40}?([\d,]{4,})(?!\s*%)/i.exec(sentence);
    if (largeBare) {
      const raw = largeBare[1].replace(/,/g, '');
      const num = parseFloat(raw);
      if (Number.isFinite(num) && num > 100) {
        issues.push({
          claim: sentence.slice(0, 200),
          severity: 'high',
          reason:
            '毛利率列可能误填了 Gross profit 金额; 毛利率应写百分比并带 %',
          evidence: '规则 gross-margin-not-dollar-amount',
          citedSources: [],
        });
      }
      continue;
    }

    if (/FY\s*2025|2025财年|FY2025/i.test(sentence) && /14[,.]?873|14873/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'high',
        reason: '毛利率应写百分比; 14,873 这类大额数字更像 Gross profit 金额而不是毛利率',
        evidence: '规则 fy2025-gross-margin-format',
        citedSources: [],
      });
    }
  }

  return issues;
}

function checkNetCapexEstimation(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (!/净资本开支|net capital expenditure|资本开支/i.test(sentence)) continue;
    if (/估算|相减|减.*自由现金流|经营现金流.*减|derived|calculated/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'medium',
        reason:
          '净资本开支应引用官方 Net capital expenditures / capital expenditures 项目; 若报告同时写 OCF 与 FCF,只能把差额作为一致性校验,不能冒充公司披露',
        evidence: '规则 net-capex-no-estimation',
        citedSources: [],
      });
    }
  }

  return issues;
}

const HBM_PRICE_AGGRESSIVE_PATTERN =
  /HBM[^。\n]{0,50}?(?:合约价|contract price|ASP)[^。\n]{0,40}?(?:数倍|数倍的?增长|several\s+times|multiple\s+times|暴涨)/i;

function checkAggressiveHbmPricing(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (!HBM_PRICE_AGGRESSIVE_PATTERN.test(sentence)) continue;

    issues.push({
      claim: sentence.slice(0, 200),
      severity: 'medium',
      reason:
        'HBM 合约价「数倍增长」表述过于激进; 建议改为「第三方机构预计仍有显著上行空间,但具体涨幅与持续性需继续验证」',
      evidence: '规则 hbm-price-aggressive',
      citedSources: [],
    });
  }

  return issues;
}

function checkValuationSectionThin(report: string, sentences: string[]): VerificationIssue[] {
  const sec8 = report.match(/(?:^|\n)##?\s*八[、.]估值[\s\S]*?(?=\n##?\s*九[、.]|\n##?\s*十[、.]|$)/);
  if (!sec8) return [];

  const text = sec8[0];
  if (!/未提供任何卖方|没有任何卖方|无卖方机构观点|资料中未提及任何机构/i.test(text)) return [];

  const hasValuationSignals = /forward\s*pe|市盈率|股价|目标价|SK\s*海力士|三星|market cap|市值/i.test(
    report,
  );
  if (hasValuationSignals) return [];

  return [
    {
      claim: text.slice(0, 200),
      severity: 'low',
      reason:
        '第八节不应仅写「无卖方观点」; 应尝试输出股价区间、Forward PE、与 SK海力士/三星及历史周期对比(资料有则写)',
      evidence: '规则 valuation-section-thin',
      citedSources: [],
    },
  ];
}

function checkTableHalfFill(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (!/资料缺失|未提取|未列示/i.test(sentence)) continue;
    if (/[\d,]+\.?\d*\s*[（(](?:资料缺失|未提取|缺失)/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'medium',
        reason:
          '表格禁止半填占位(如「155.40(资料缺失)」); 缺数据应写「未列示，需补原始 10-K」',
        evidence: '规则 table-half-fill',
        citedSources: [],
      });
    }
  }

  return issues;
}

function checkScaSourceContradiction(report: string): VerificationIssue[] {
  const issues: VerificationIssue[] = [];
  const scaBlocks = report.match(/[^。\n]{0,120}?(?:SCA|战略客户|220\s*亿|take-or-pay|价格底线)[^。\n]{0,200}/gi) ?? [];

  for (const block of scaBlocks) {
    if (
      /take-or-pay|现金定金|价格底线|take or pay|price floor/i.test(block) &&
      /资料中未(?:直接)?提供|未直接提供证据|无证据块|缺乏证据/i.test(report.slice(Math.max(0, report.indexOf(block) - 200), report.indexOf(block) + block.length + 200))
    ) {
      issues.push({
        claim: block.slice(0, 200),
        severity: 'high',
        reason:
          'SCA 条款细节与「资料未提供证据」矛盾; 仅有媒体报道时应写「据 Reuters/XX 报道…具体条款需以公司披露为准」',
        evidence: '规则 sca-source-contradiction',
        citedSources: [],
      });
      break;
    }
  }

  return issues;
}

function checkStockPriceDateConsistency(sentences: string[]): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const sentence of sentences) {
    if (!/股价|收盘价|share price|stock price/i.test(sentence)) continue;
    if (!/\d{3,4}(?:\.\d+)?\s*美元/.test(sentence)) continue;

    const prices = [...sentence.matchAll(/(\d{3,4}(?:\.\d{2})?)\s*美元/g)].map((m) => parseFloat(m[1]));
    const uniquePrices = [...new Set(prices.filter((p) => p > 100))];
    const hasDate = /20\d{2}年?\d{0,2}月?\d{0,2}日?|截至|as of|July|Jul|7月/i.test(sentence);

    if (uniquePrices.length >= 2 && Math.max(...uniquePrices) - Math.min(...uniquePrices) > 5) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'low',
        reason: `同句出现多个收盘价(${uniquePrices.join('/')}美元); 建议统一为单一约数并标注日期(如截至7月2日约976美元)`,
        evidence: '规则 stock-price-multiple-values',
        citedSources: [],
      });
    } else if (!hasDate && /9[0-9]{2}\.\d+/.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'low',
        reason: '引用股价应标注交易日期(如截至2026年7月2日),并统一为约数(如约976美元)',
        evidence: '规则 stock-price-missing-date',
        citedSources: [],
      });
    }
  }

  return issues;
}

function financialPeriodRank(period: string): number {
  const fq = /^FQ([1-4])-(\d{2})$/i.exec(period);
  if (fq) return 2000 + parseInt(fq[2], 10) * 10 + parseInt(fq[1], 10);
  const fy = /^FY(\d{2})$/i.exec(period);
  if (fy) return 1000 + parseInt(fy[1], 10) * 10;
  return 0;
}

function latestLedgerQuarter(ledger: FinancialFactLedger): string | undefined {
  return [
    ...new Set(
      ledger.facts
        .filter((f) => f.category === 'quarterly_latest_earnings')
        .map((f) => f.period)
        .filter((p) => /^FQ\d-\d{2}$/i.test(p)),
    ),
  ].sort((a, b) => financialPeriodRank(b) - financialPeriodRank(a))[0];
}

function factDisplayValue(fact: FinancialFact): string {
  return `${fact.value} ${fact.unit}`;
}

function findLedgerFact(
  ledger: FinancialFactLedger,
  period: string,
  metric: FinancialMetric,
  basis?: FinancialFact['basis'],
  category?: FinancialFact['category'],
): FinancialFact | undefined {
  return ledger.facts.find(
    (f) =>
      f.period === period &&
      f.metric === metric &&
      (!basis || f.basis === basis) &&
      (!category || f.category === category),
  );
}

type MarginClaim = {
  basis?: 'GAAP' | 'Non-GAAP';
  value: number;
  raw: string;
};

function extractMarginClaims(sentence: string): MarginClaim[] {
  const claims: MarginClaim[] = [];
  const seen = new Set<string>();
  const basisPatterns: Array<{ basis: 'GAAP' | 'Non-GAAP'; pattern: RegExp }> = [
    {
      basis: 'Non-GAAP',
      pattern: /Non-GAAP[^。\n]{0,50}?(?:毛利率|gross margin)[^。\n\d%]{0,30}?(\d{1,3}(?:\.\d+)?)\s*%/gi,
    },
    {
      basis: 'GAAP',
      pattern: /(?:^|[^-])GAAP[^。\n]{0,50}?(?:毛利率|gross margin)[^。\n\d%]{0,30}?(\d{1,3}(?:\.\d+)?)\s*%/gi,
    },
  ];

  for (const { basis, pattern } of basisPatterns) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(sentence)) !== null) {
      const value = parseFloat(match[1]);
      if (!Number.isFinite(value)) continue;
      const key = `${basis ?? 'generic'}:${value}:${match.index}`;
      if (seen.has(key)) continue;
      seen.add(key);
      claims.push({ basis, value, raw: match[0] });
    }
  }

  if (claims.length > 0) return claims;

  const generic = /(?:毛利率|gross margin)[^。\n\d%]{0,30}?(\d{1,3}(?:\.\d+)?)\s*%/gi;
  let genericMatch: RegExpExecArray | null;
  while ((genericMatch = generic.exec(sentence)) !== null) {
    const value = parseFloat(genericMatch[1]);
    if (!Number.isFinite(value)) continue;
    claims.push({ value, raw: genericMatch[0] });
  }

  return claims;
}

function expectedMarginFact(
  facts: FinancialFact[],
  claim: MarginClaim,
  guidance: boolean,
): FinancialFact | undefined {
  if (guidance) {
    if (claim.basis === 'GAAP') {
      return facts.find((f) => f.metric === 'guidance_margin' && f.basis === 'GAAP Guidance');
    }
    if (claim.basis === 'Non-GAAP') {
      return facts.find((f) => f.metric === 'guidance_margin' && f.basis === 'Non-GAAP Guidance');
    }
    return facts.find((f) => f.metric === 'guidance_margin');
  }

  if (claim.basis === 'GAAP') {
    return facts.find((f) => f.metric === 'gross_margin' && f.basis === 'GAAP');
  }
  if (claim.basis === 'Non-GAAP') {
    return facts.find((f) => f.metric === 'gross_margin' && f.basis === 'Non-GAAP');
  }
  return facts.find((f) => f.metric === 'gross_margin' && f.basis === 'Consolidated');
}

function metricChinesePattern(metric: FinancialMetric): RegExp {
  switch (metric) {
    case 'revenue':
      return /营收|收入|revenue|net sales/i;
    case 'gaap_net_income':
      return /GAAP[^。\n]{0,20}?净利润|GAAP net income/i;
    case 'non_gaap_net_income':
      return /Non-GAAP[^。\n]{0,20}?净利润|Non-GAAP net income/i;
    case 'gross_margin':
      return /毛利率|gross margin/i;
    case 'operating_cash_flow':
      return /经营现金流|operating cash flow|cash provided by operating/i;
    default:
      return new RegExp(metric, 'i');
  }
}

function annualPeriodAliases(period: string): string[] {
  const yy = /^FY(\d{2})$/i.exec(period)?.[1];
  if (!yy) return [period];
  const yyyy = `20${yy}`;
  return [period, `FY${yyyy}`, `FY ${yyyy}`, `${yyyy}财年`, `财年${yyyy}`, `fiscal ${yyyy}`, `fiscal year ${yyyy}`];
}

function parseFactUsdToYi(fact: FinancialFact): number | null {
  if (fact.unit !== 'USD') return null;
  const match = /\$?\s*([\d,.]+)\s*([BM]|billion|million)\b/i.exec(fact.value);
  if (!match) return null;
  const value = parseFloat(match[1].replace(/,/g, ''));
  if (!Number.isFinite(value)) return null;
  const unit = match[2].toLowerCase();
  if (unit === 'b' || unit === 'billion') return value * 10;
  if (unit === 'm' || unit === 'million') return value / 100;
  return null;
}

function parseMetricSpecificYiAmounts(text: string, metric: FinancialMetric): number[] {
  const patterns: RegExp[] = [];
  const amount = '([\\d,]+(?:\\.\\d+)?)\\s*亿\\s*美元';
  switch (metric) {
    case 'revenue':
      patterns.push(new RegExp(`(?:营收|收入|revenue|net sales)[^。\\n|]{0,40}?${amount}`, 'gi'));
      break;
    case 'gaap_net_income':
      patterns.push(new RegExp(`GAAP[^。\\n|]{0,30}?(?:净利润|net income)[^。\\n|]{0,40}?${amount}`, 'gi'));
      break;
    case 'non_gaap_net_income':
      patterns.push(new RegExp(`Non-GAAP[^。\\n|]{0,30}?(?:净利润|net income)[^。\\n|]{0,40}?${amount}`, 'gi'));
      break;
    case 'operating_cash_flow':
      patterns.push(new RegExp(`(?:经营现金流|operating cash flow|cash provided by operating)[^。\\n|]{0,50}?${amount}`, 'gi'));
      break;
    default:
      return [];
  }

  const values: number[] = [];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const value = parseFloat(match[1].replace(/,/g, ''));
      if (Number.isFinite(value)) values.push(value);
    }
  }
  return values;
}

function parseMarkdownRowNumbers(line: string): number[] {
  if (!line.includes('|')) return [];
  return line
    .split('|')
    .map((cell) => cell.trim())
    .filter(Boolean)
    .filter((cell) => !/^FY\s*\d{2,4}$/i.test(cell) && !/^20\d{2}财年$/.test(cell))
    .map((cell) => /^-?\d{1,5}(?:,\d{3})*(?:\.\d+)?$/.exec(cell.replace(/\s*亿美元$/i, ''))?.[0])
    .filter((raw): raw is string => Boolean(raw))
    .map((raw) => parseFloat(raw.replace(/,/g, '')))
    .filter((value) => Number.isFinite(value));
}

function extractAnnualMoneyClaims(
  report: string,
  period: string,
  metric: FinancialMetric,
): Array<{ text: string; value: number }> {
  const aliases = annualPeriodAliases(period);
  const metricPattern = metricChinesePattern(metric);
  const lines = report
    .split(/\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && aliases.some((alias) => new RegExp(alias.replace(/\s+/g, '\\s*'), 'i').test(line)));
  const claims: Array<{ text: string; value: number }> = [];

  for (const line of lines) {
    if (metricPattern.test(line)) {
      const values = parseMetricSpecificYiAmounts(line, metric);
      for (const value of values) claims.push({ text: line, value });
      continue;
    }

    if (metric === 'revenue' && line.includes('|')) {
      const values = parseMarkdownRowNumbers(line);
      if (values.length > 0) claims.push({ text: line, value: values[0] });
    }
  }

  return claims;
}

function isMaterialMismatch(claimedYi: number, expectedYi: number): boolean {
  const tolerance = Math.max(0.5, Math.abs(expectedYi) * 0.015);
  return Math.abs(claimedYi - expectedYi) > tolerance;
}

function checkLedgerBackedReport(report: string, sentences: string[], ledger?: FinancialFactLedger): VerificationIssue[] {
  if (!ledger || ledger.facts.length === 0) return [];
  const issues: VerificationIssue[] = [];

  const annualFacts = ledger.facts.filter((f) => f.category === 'annual_financials');
  const annualPeriods = [...new Set(annualFacts.map((f) => f.period).filter((p) => /^FY\d{2}$/i.test(p)))];
  const annualRequired: Array<{ metric: FinancialMetric; basis?: FinancialFact['basis']; label: string }> = [
    { metric: 'revenue', label: '营收' },
    { metric: 'gaap_net_income', basis: 'GAAP', label: 'GAAP净利润' },
    { metric: 'non_gaap_net_income', basis: 'Non-GAAP', label: 'Non-GAAP净利润' },
    { metric: 'operating_cash_flow', label: '经营现金流' },
  ];

  for (const period of annualPeriods) {
    const yearText = `20${period.slice(2)}`;
    for (const item of annualRequired) {
      const fact = findLedgerFact(ledger, period, item.metric, item.basis, 'annual_financials');
      if (!fact) continue;
      const metricPattern = metricChinesePattern(item.metric);
      const blankSentence = sentences.find(
        (s) =>
          (s.includes(period) || s.includes(yearText)) &&
          metricPattern.test(s) &&
          /未列示|未披露|未覆盖|缺失|留空|资料中未提及/i.test(s),
      );
      if (!blankSentence) continue;
      issues.push({
        claim: blankSentence.slice(0, 200),
        severity: 'high',
        reason: `${period} ${item.label} 在 Financial Fact Ledger 中已有官方值 ${factDisplayValue(fact)}，报告不应写未列示/未覆盖`,
        evidence: `ledger ${fact.evidenceId}`,
        citedSources: [],
      });
    }
  }

  for (const fact of annualFacts) {
    if (!['revenue', 'gaap_net_income', 'non_gaap_net_income', 'operating_cash_flow'].includes(fact.metric)) continue;
    const expectedYi = parseFactUsdToYi(fact);
    if (expectedYi === null) continue;
    const claims = extractAnnualMoneyClaims(report, fact.period, fact.metric);
    const mismatch = claims.find((claim) => isMaterialMismatch(claim.value, expectedYi));
    if (!mismatch) continue;
    issues.push({
      claim: mismatch.text.slice(0, 200),
      severity: 'high',
      reason: `${fact.period} ${fact.label} 应使用 annual_financials ledger 值 ${factDisplayValue(fact)}（约 ${expectedYi.toFixed(1)} 亿美元）；报告中的 ${mismatch.value} 亿美元可能来自季度、TTM、旧表或单位误读`,
      evidence: `ledger ${fact.evidenceId}`,
      citedSources: [],
    });
  }

  const annualSet = new Set(annualPeriods.map((p) => p.toUpperCase()));
  const nonAnnualFyPeriods = [
    ...new Set(
      ledger.facts
        .filter((f) => f.category !== 'annual_financials' && /^FY\d{2}$/i.test(f.period))
        .map((f) => f.period.toUpperCase()),
    ),
  ].filter((period) => !annualSet.has(period));
  for (const period of nonAnnualFyPeriods) {
    const aliases = annualPeriodAliases(period);
    const suspicious = sentences.find(
      (s) =>
        aliases.some((alias) => new RegExp(alias.replace(/\s+/g, '\\s*'), 'i').test(s)) &&
        /近三年|年度表|财务表现|全年|完整财年|营收|净利润|经营现金流/i.test(s),
    );
    if (!suspicious) continue;
    issues.push({
      claim: suspicious.slice(0, 200),
      severity: 'high',
      reason: `${period} 未出现在 annual_financials ledger 中，不应作为完整财年写入近三年年度表；请补官方 10-K/全年结果，或删除该 FY 年度行`,
      evidence: 'ledger annual_category_boundary',
      citedSources: [],
    });
  }

  const latest = latestLedgerQuarter(ledger);
  if (latest) {
    const latestFacts = ledger.facts.filter((f) => f.period === latest && f.category === 'quarterly_latest_earnings');
    // 与 ledger 的 formatValidationMatrix 同口径：当前指引 = 期间不早于最新财季的 guidance。
    const guidanceFacts = ledger.facts.filter(
      (f) => f.category === 'guidance' && financialPeriodRank(f.period) >= financialPeriodRank(latest),
    );
    const hasGaapMargin = latestFacts.some((f) => f.metric === 'gross_margin' && f.basis === 'GAAP');
    const hasNonGaapMargin = latestFacts.some((f) => f.metric === 'gross_margin' && f.basis === 'Non-GAAP');
    for (const sentence of sentences) {
      if (!sentence.includes(latest) && !/最新财报|最近一季|第七节|FQ4|第四财季|指引|outlook|guidance/i.test(sentence)) {
        continue;
      }
      if (!/毛利率|gross margin/i.test(sentence)) continue;
      if (/分部|segment|business unit|CMBU|CDBU|MCBU|AEBU|Data Center|Gaming|Automotive|Client|Embedded/i.test(sentence)) {
        continue;
      }

      const guidance = /FQ4|第四财季|指引|outlook|guidance|Business Outlook/i.test(sentence);
      for (const marginClaim of extractMarginClaims(sentence)) {
        if (!marginClaim.basis && !guidance && hasGaapMargin && hasNonGaapMargin) {
          issues.push({
            claim: sentence.slice(0, 200),
            severity: 'medium',
            reason: `${latest} ledger 同时覆盖 GAAP 与 Non-GAAP 毛利率，报告中公司级毛利率必须标明口径，不能只写泛称毛利率`,
            evidence: 'ledger gross_margin_basis',
            citedSources: [],
          });
          break;
        }

        const expectedFact = expectedMarginFact(guidance ? guidanceFacts : latestFacts, marginClaim, guidance);
        if (!expectedFact) continue;
        const expected = parseFloat(expectedFact.value.replace(/,/g, ''));
        if (!Number.isFinite(expected) || Math.abs(marginClaim.value - expected) <= 0.3) continue;

        issues.push({
          claim: sentence.slice(0, 200),
          severity: 'high',
          reason: `${latest}${guidance ? ' 指引' : ''}${marginClaim.basis ? ` ${marginClaim.basis}` : ''} 毛利率应使用 ledger 值 ${factDisplayValue(expectedFact)}；当前句子可能混入分部毛利率、旧口径或四舍五入错误`,
          evidence: `ledger ${expectedFact.evidenceId}`,
          citedSources: [],
        });
        break;
      }
    }

    const representative = latestFacts.find((f) => f.periodEndDate && f.sourceDate);
    if (representative?.periodEndDate && representative.sourceDate) {
      const sourceDate = representative.sourceDate;
      const sourceDateText = sourceDate.replace(/-/g, '年').replace(/年(\d{2})年(\d{2})$/, '年$1月$2日');
      const sourceDateLooseText = sourceDate.replace(
        /^(20\d{2})-(\d{1,2})-(\d{1,2})$/,
        (_m, y, m, d) => `${y}年${Number(m)}月${Number(d)}日`,
      );
      const compactSourceDate = sourceDate.replace(/-/g, '');
      const wrongDateSentence = sentences.find(
        (s) =>
          (s.includes(latest) || /最新财报|最近一季|第七节/i.test(s)) &&
          /截至|期末|period ended/i.test(s) &&
          (s.includes(sourceDate) ||
            s.includes(compactSourceDate) ||
            s.includes(sourceDateText) ||
            s.includes(sourceDateLooseText)),
      );
      if (wrongDateSentence) {
        issues.push({
          claim: wrongDateSentence.slice(0, 200),
          severity: 'high',
          reason: `${latest} 的报告期结束日是 ${representative.periodEndDate}，${sourceDate} 是资料/发布日；不要写成「截至 ${sourceDate}」`,
          evidence: `ledger ${representative.evidenceId}`,
          citedSources: [],
        });
      }
    }

    const hasGuidance = guidanceFacts.some((f) => /^guidance_/.test(f.metric));
    if (hasGuidance) {
      const guidanceMissing = sentences.find(
        (s) =>
          /指引|guidance|outlook|Business Outlook/i.test(s) &&
          /未提供|未披露|未提取|缺失|没有/i.test(s),
      );
      if (guidanceMissing) {
        const fact = guidanceFacts.find((f) => /^guidance_/.test(f.metric));
        issues.push({
          claim: guidanceMissing.slice(0, 200),
          severity: 'high',
          reason: `${latest} ledger 已覆盖官方 Business Outlook/Guidance，报告不应写指引缺失`,
          evidence: fact ? `ledger ${fact.evidenceId}` : 'ledger guidance',
          citedSources: [],
        });
      }
    }
  }

  return issues;
}

// ============ 通用数字审计（白名单制）============
// 冲突值使用检测 + 核心财务数字必须能在 ledger 白名单中找到。

// 含上期对比的句子里常出现官方对比数字（如"较上季度的 80.5 亿美元"），
// 这些数字合法但通常不在 ledger 里，跳过以免误报。
const PRIOR_PERIOD_MARKERS =
  /上季度|上一季度|前一季度|去年同期|同期相比|环比|同比|prior quarter|year-ago|a year ago|compared to/i;

const GUIDANCE_CONTEXT = /指引|guidance|outlook|Business Outlook/i;
const SEGMENT_CONTEXT = /分部|segment|business unit|CMBU|CDBU|MCBU|AEBU/i;

function auditKeywordPattern(metric: FinancialMetric): RegExp | null {
  switch (metric) {
    case 'revenue':
      return /营收|收入|revenue|net sales/i;
    case 'gaap_net_income':
      return /(?<!Non-)GAAP[^。\n]{0,20}?(?:净利润|net income)/i;
    case 'non_gaap_net_income':
      return /Non-GAAP[^。\n]{0,20}?(?:净利润|net income)/i;
    case 'operating_cash_flow':
      return /经营现金流|operating cash flow|cash provided by operating/i;
    case 'free_cash_flow':
      return /自由现金流|free cash flow|FCF/i;
    case 'capital_expenditures':
      return /净资本开支|资本开支|资本支出|CapEx|capital expenditures/i;
    case 'gaap_eps':
      return /(?<!Non-)GAAP[^。\n]{0,12}?(?:EPS|每股收益|每股盈利)/i;
    case 'non_gaap_eps':
      return /Non-GAAP[^。\n]{0,12}?(?:EPS|每股收益|每股盈利)/i;
    case 'guidance_revenue':
      return /(?:指引|guidance|outlook)[^。\n]{0,60}?(?:营收|收入|revenue|net sales)|(?:营收|收入|revenue|net sales)[^。\n]{0,30}?(?:指引|guidance)/i;
    case 'guidance_eps':
      return /(?:指引|guidance|outlook)[^。\n]{0,60}?EPS|EPS[^。\n]{0,30}?(?:指引|guidance)/i;
    case 'gross_margin':
    case 'guidance_margin':
      return /毛利率|gross margin/i;
    default:
      return null;
  }
}

// 关键词后的金额，统一折算为百万美元（1 亿美元 = 100 USD_M）。
function extractUsdMillionClaims(sentence: string, keyword: RegExp): number[] {
  const claims: number[] = [];
  const yiPattern = new RegExp(`(?:${keyword.source})[^。\\n|]{0,40}?([\\d,]+(?:\\.\\d+)?)\\s*亿\\s*美元`, 'gi');
  const dollarPattern = new RegExp(
    `(?:${keyword.source})[^。\\n|]{0,40}?\\$([\\d,]+(?:\\.\\d+)?)\\s*(billion|million|[BM])\\b`,
    'gi',
  );

  let match: RegExpExecArray | null;
  while ((match = yiPattern.exec(sentence)) !== null) {
    const n = parseFloat(match[match.length - 1].replace(/,/g, ''));
    if (Number.isFinite(n)) claims.push(n * 100);
  }
  while ((match = dollarPattern.exec(sentence)) !== null) {
    const n = parseFloat(match[match.length - 2].replace(/,/g, ''));
    if (!Number.isFinite(n)) continue;
    const scale = match[match.length - 1];
    claims.push(/^b/i.test(scale) ? n * 1000 : n);
  }
  return claims;
}

function extractPerShareClaims(sentence: string, keyword: RegExp): number[] {
  const claims: number[] = [];
  const pattern = new RegExp(
    `(?:${keyword.source})[^。\\n|]{0,30}?(?:\\$([\\d,]+(?:\\.\\d+)?)|([\\d,]+(?:\\.\\d+)?)\\s*美元)`,
    'gi',
  );
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(sentence)) !== null) {
    const raw = match[match.length - 2] ?? match[match.length - 1];
    const n = parseFloat((raw ?? '').replace(/,/g, ''));
    if (Number.isFinite(n)) claims.push(n);
  }
  return claims;
}

function extractPercentClaims(sentence: string, keyword: RegExp): number[] {
  const claims: number[] = [];
  const pattern = new RegExp(`(?:${keyword.source})[^。\\n\\d%]{0,30}?(\\d{1,3}(?:\\.\\d+)?)\\s*%`, 'gi');
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(sentence)) !== null) {
    const n = parseFloat(match[match.length - 1]);
    if (Number.isFinite(n)) claims.push(n);
  }
  return claims;
}

function auditAmountsAgree(claim: number, expected: number, unit: string): boolean {
  const diff = Math.abs(claim - expected);
  if (unit === '%') return diff <= 0.3;
  if (unit === 'USD/share') return diff <= 0.02;
  return diff <= Math.max(50, Math.abs(expected) * 0.015);
}

function extractClaimsForUnit(sentence: string, keyword: RegExp, unit: string): number[] {
  if (unit === '%') return extractPercentClaims(sentence, keyword);
  if (unit === 'USD/share') return extractPerShareClaims(sentence, keyword);
  return extractUsdMillionClaims(sentence, keyword);
}

// 第一步中同级官方来源冲突的数值已从 ledger 移除，但原始 evidence 文本仍含这些数字；
// 这里检测报告是否捡回了任一冲突值。
function checkConflictedValueUsage(sentences: string[], ledger?: FinancialFactLedger): VerificationIssue[] {
  const conflicts = ledger?.conflicts ?? [];
  if (conflicts.length === 0) return [];
  const issues: VerificationIssue[] = [];

  for (const conflict of conflicts) {
    const keyword = auditKeywordPattern(conflict.metric);
    if (!keyword) continue;

    for (const candidate of conflict.candidates) {
      const expected = parseFactAmount(candidate.value, candidate.unit);
      if (expected === undefined) continue;

      const hit = sentences.find(
        (sentence) =>
          keyword.test(sentence) &&
          extractClaimsForUnit(sentence, keyword, candidate.unit).some((claim) =>
            auditAmountsAgree(claim, expected, candidate.unit),
          ),
      );
      if (!hit) continue;

      issues.push({
        claim: hit.slice(0, 200),
        severity: 'high',
        reason: `${conflict.period} ${conflict.label} 的官方来源数值冲突（${conflict.candidates
          .map((c) => `${c.value} ${c.unit}`)
          .join(' vs ')}），已从 ledger 移除；报告不得采用其中任一数值（此处用了 ${candidate.value}），必须写明官方数据冲突`,
        evidence: '规则 conflicted-value-used',
        citedSources: [],
      });
      break;
    }
  }

  return issues;
}

// 白名单审计：核心财务指标的金额必须能在同 metric 的 ledger 事实中找到（容差内），
// 否则可能是模型推算、期间拼接或单位误读。ledger 没覆盖的 metric 不审（避免误报）。
const AUDITED_MONEY_METRICS: FinancialMetric[] = [
  'revenue',
  'gaap_net_income',
  'non_gaap_net_income',
  'operating_cash_flow',
  'free_cash_flow',
  'capital_expenditures',
];
const AUDITED_EPS_METRICS: FinancialMetric[] = ['gaap_eps', 'non_gaap_eps'];

function checkUnledgeredCoreFinancials(sentences: string[], ledger?: FinancialFactLedger): VerificationIssue[] {
  if (!ledger || ledger.facts.length === 0) return [];
  const issues: VerificationIssue[] = [];

  const audit = (metric: FinancialMetric, unit: string) => {
    // amount 可能缺失（旧断点数据、手工构造的 ledger），现算兜底。
    const facts = ledger.facts
      .filter((f) => f.metric === metric)
      .map((f) => ({ ...f, amount: f.amount ?? parseFactAmount(f.value, f.unit) }))
      .filter((f) => f.amount !== undefined);
    if (facts.length === 0) return;
    const keyword = auditKeywordPattern(metric);
    if (!keyword) return;

    for (const sentence of sentences) {
      if (PRIOR_PERIOD_MARKERS.test(sentence)) continue;
      if (GUIDANCE_CONTEXT.test(sentence)) continue;
      if ((metric === 'revenue' || metric === 'gaap_net_income' || metric === 'non_gaap_net_income') && SEGMENT_CONTEXT.test(sentence)) {
        continue;
      }
      if (!keyword.test(sentence)) continue;

      const claims = extractClaimsForUnit(sentence, keyword, unit);
      const offender = claims.find(
        (claim) => !facts.some((fact) => auditAmountsAgree(claim, fact.amount as number, unit)),
      );
      if (offender === undefined) continue;

      const available = facts
        .slice(0, 3)
        .map((f) => `${f.period}${f.basis ? `/${f.basis}` : ''} ${factDisplayValue(f)}`)
        .join('、');
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'medium',
        reason: `该句的${unit === 'USD/share' ? ' EPS' : '金额'}不在官方 ledger 白名单中（ledger 同指标值：${available}）；可能为模型推算、期间拼接或单位误读，需核对来源`,
        evidence: `规则 unledgered-financial-number:${metric}`,
        citedSources: [],
      });
    }
  };

  for (const metric of AUDITED_MONEY_METRICS) audit(metric, 'USD');
  for (const metric of AUDITED_EPS_METRICS) audit(metric, 'USD/share');

  return issues;
}

// 占位符渲染的两类残留：{{fact:...}} 原样留在报告里（渲染层没跑到，或断点续跑 ID 对不上），
// 或渲染层输出的「未收录事实」标记（模型写了 ledger 里不存在的 ID）。
function checkUnrenderedFactPlaceholders(report: string): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  for (const match of [...report.matchAll(/\{\{fact:([^}\n]{1,80})\}\}/g)].slice(0, 3)) {
    issues.push({
      claim: report.slice(Math.max(0, (match.index ?? 0) - 60), (match.index ?? 0) + match[0].length + 40).trim().slice(0, 200),
      severity: 'high',
      reason: `占位符 {{fact:${match[1]}}} 未被渲染层替换；该处财务数字缺失，需检查渲染链路或事实 ID`,
      evidence: '规则 unrendered-fact-placeholder',
      citedSources: [],
    });
  }

  for (const match of [...report.matchAll(/⚠️\[未收录事实:([^\]\n]{1,80})\]/g)].slice(0, 3)) {
    issues.push({
      claim: report.slice(Math.max(0, (match.index ?? 0) - 60), (match.index ?? 0) + match[0].length + 40).trim().slice(0, 200),
      severity: 'high',
      reason: `模型引用了 ledger 中不存在的事实 ID「${match[1]}」；该处数字未输出，需人工核对模型意图或补充 ledger 覆盖`,
      evidence: '规则 unknown-fact-id',
      citedSources: [],
    });
  }

  return issues;
}

function checkValuationCrossSentenceConsistency(report: string): VerificationIssue[] {
  const sec8 = report.match(/(?:^|\n)##?\s*八[、.]估值[\s\S]*?(?=\n##?\s*九[、.]|\n##?\s*十[、.]|$)/);
  if (!sec8) return [];
  const text = sec8[0];
  const issues: VerificationIssue[] = [];
  const highValues = [...text.matchAll(/(?:高点|最高|52周高点|52-week high|52 week high)[^。\n]{0,40}?(\d{2,5}(?:\.\d+)?)\s*美元/gi)]
    .map((m) => parseFloat(m[1]))
    .filter((n) => Number.isFinite(n));
  const unique = [...new Set(highValues)];
  if (unique.length >= 2) {
    const min = Math.min(...unique);
    const max = Math.max(...unique);
    if (max / Math.max(min, 1) >= 1.15 && !/同一日期|统一日期|不同日期|拆股|split|口径不同|截至/i.test(text)) {
      issues.push({
        claim: text.slice(0, 200),
        severity: 'medium',
        reason: `估值节出现多个高点/52周高点(${unique.join('/')}美元)且未解释日期或口径差异；应统一来源和日期，或明确说明口径不同`,
        evidence: '规则 valuation-high-date-inconsistent',
        citedSources: [],
      });
    }
  }

  if (
    /·C\]/.test(text) &&
    /(?:股价|市值|market cap|P\/?E|PE|市盈率)[^。\n]{0,80}?\d{2,5}\.\d{2}/i.test(text) &&
    !/约|大约|区间|范围|口径|差异|不同来源|据|平台|date|as of|截至/i.test(text)
  ) {
    issues.push({
      claim: text.slice(0, 200),
      severity: 'medium',
      reason:
        '估值节使用 C 级平台/媒体资料时，不应输出精确点估计式股价/市值/PE 结论；应改成区间、约数，并说明来源日期和口径差异',
      evidence: '规则 valuation-c-tier-precise-point',
      citedSources: [],
    });
  }

  return issues;
}

function extractSentences(text: string): string[] {
  return text
    .split(/(?<=[。！？\n])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10);
}

export function checkFinancialSanity(report: string, ledger?: FinancialFactLedger): VerificationResult {
  const issues: VerificationIssue[] = [];
  const sentences = extractSentences(report);

  for (const sentence of sentences) {
    for (const rule of MAGNITUDE_RULES) {
      rule.pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = rule.pattern.exec(sentence)) !== null) {
        const value = rule.parseValue(match);
        if (value === null || value <= rule.maxAllowed) continue;

        issues.push({
          claim: sentence.slice(0, 200),
          severity: rule.severity,
          reason: rule.reason(value),
          evidence: `规则 ${rule.id}：检测到 ${value} 亿美元`,
          citedSources: [],
        });
        break;
      }
    }
  }

  issues.push(...checkHbmShareCaution(sentences));
  issues.push(...checkConsolidatedEarningsMixups(sentences));
  issues.push(...checkLatestQuarterMislabel(sentences));
  issues.push(...checkEarningsNarrativeErrors(sentences));
  issues.push(...checkRevenueBasisErrors(sentences));
  issues.push(...checkCashFlowConsistency(sentences));
  issues.push(...checkGrossMarginFormatErrors(sentences));
  issues.push(...checkNetCapexEstimation(sentences));
  issues.push(...checkAggressiveHbmPricing(sentences));
  issues.push(...checkValuationSectionThin(report, sentences));
  issues.push(...checkTableHalfFill(sentences));
  issues.push(...checkScaSourceContradiction(report));
  issues.push(...checkStockPriceDateConsistency(sentences));
  issues.push(...checkLedgerBackedReport(report, sentences, ledger));
  issues.push(...checkConflictedValueUsage(sentences, ledger));
  issues.push(...checkUnledgeredCoreFinancials(sentences, ledger));
  issues.push(...checkUnrenderedFactPlaceholders(report));
  issues.push(...checkValuationCrossSentenceConsistency(report));

  const deduped = dedupeByClaim(issues).slice(0, 10);

  return {
    totalChecked: sentences.length,
    issuesFound: deduped.length,
    issues: deduped,
    summary:
      deduped.length === 0
        ? `财务量级检查通过（扫描 ${sentences.length} 句）`
        : `财务量级检查发现 ${deduped.length} 处可疑数字（可能为单位/指标混淆）`,
    mode: 'quick',
  };
}

function dedupeByClaim(issues: VerificationIssue[]): VerificationIssue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const key = `${i.evidence}:${i.claim.slice(0, 60)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
