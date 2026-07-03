// 报告生成后的财务量级 sanity check（纯规则，不调用 LLM）。
// 主要拦截 Billion/Million 混淆、EPS 误当营收、单季营收/CapEx 离谱等常见错误。

import type { VerificationIssue, VerificationResult } from './verifier';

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
      /(?:Q[1-4]|FQ[1-4]|第[一二三四1-4]财?季|第三财季|第四财季)[^。\n]{0,100}?(\d{2,3}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 550,
    severity: 'high',
    reason: (v) =>
      `财季上下文中出现 ${v} 亿美元，请确认是 net sales 而非 EPS/目标价，并核对 billion/million 是否多读一位`,
  },
  {
    id: 'bare-large-revenue-yi',
    pattern: /(?:营收|收入|net sales|revenue)\s*(?:为|约|达)?\s*([3-9]\d{2})(?:\.\d+)?\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 550,
    severity: 'high',
    reason: (v) =>
      `${v} 亿美元营收量级异常，常见单季约 60–100 亿美元；请核对是否误读 8.5B 为 85B 或 41.5B`,
  },
  {
    id: 'quarterly-revenue-usd',
    pattern:
      /(?:单季度|季度|Q[1-4]|FQ[1-4]|第三?季度|第四?季度)[^。\n]{0,40}?(?:营收|收入|net sales|revenue)[^。\n]{0,30}?(\d{2,3}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 550,
    severity: 'high',
    reason: (v) =>
      `单季度营收 ${v} 亿美元（≈$${v / 10}B）对存储原厂来说量级异常，常见为 60–100 亿美元区间；请核对是否把 EPS/其他指标误当营收，或 Billion/Million 单位解析错误`,
  },
  {
    id: 'quarterly-revenue-guidance-usd',
    pattern:
      /(?:下季度|下一季度|Q[1-4]|FQ[1-4]|fourth quarter|guidance|指引)[^。\n]{0,50}?(?:营收|收入|net sales|revenue)[^。\n]{0,30}?(\d{2,3}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 550,
    severity: 'high',
    reason: (v) =>
      `季度营收指引 ${v} 亿美元量级异常，请核对原文是 billion 还是 million，以及是否为 EPS/股价等其他指标`,
  },
  {
    id: 'annual-capex-usd',
    pattern:
      /(?:CapEx|CAPEX|资本开支|资本支出)[^。\n]{0,30}?(\d{2,3}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 100,
    severity: 'high',
    reason: (v) =>
      `CapEx ${v} 亿美元量级异常（单季常见 30–90 亿美元，年度常见 100–300 亿美元），请核对是否多乘 10 倍`,
  },
  {
    id: 'annual-revenue-usd',
    pattern:
      /(?:全年|年度|FY\s*20\d{2}|fiscal year)[^。\n]{0,40}?(?:营收|收入|net sales|revenue)[^。\n]{0,30}?(\d{3,4}(?:\.\d+)?)\s*亿美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 400,
    severity: 'medium',
    reason: (v) =>
      `年度营收 ${v} 亿美元量级偏高，请核对是否为累计误读或单位错误（存储原厂年度营收通常在 250–350 亿美元区间）`,
  },
  {
    id: 'outlook-eps-rounding-high',
    pattern:
      /(?:指引|outlook|guidance|下一财季|下季度|FQ[1-4]|fourth quarter)[^。\n]{0,80}?(?:Non-GAAP\s*)?EPS[^。\n]{0,30}?(?:约|达|为|至)?\s*(\d{2,3}(?:\.\d+)?)\s*美元/gi,
    parseValue: (m) => parseUsdYiFromMatch(m[1]),
    maxAllowed: 33,
    severity: 'high',
    reason: (v) =>
      `下一财季 EPS 指引 ${v} 美元可能高于官方 Non-GAAP 区间上限，请核对 Business Outlook 原文区间（勿把 C 级媒体约数四舍五入到区间外）`,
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
      if (rev >= 350 && gaap < 150) {
        issues.push({
          claim: sentence.slice(0, 200),
          severity: 'high',
          reason: `营收 ${rev} 亿但 GAAP 净利润仅 ${gaap} 亿，可能误读分部收入或非 consolidated 指标；AI 周期头部存储厂 consolidated GAAP 净利润通常在 200–300 亿美元`,
          evidence: '规则 consolidated-gaap-net-income-low',
          citedSources: [],
        });
      }
    }

    if (/FQ3|第三财季/i.test(sentence) && revMatch) {
      const rev = parseFloat(revMatch[1]);
      if (rev >= 418 && rev <= 430) {
        issues.push({
          claim: sentence.slice(0, 200),
          severity: 'high',
          reason: `FQ3 营收 ${rev} 亿美元可能来自截图/媒体舍入，请核对官方 Revenue of $41.456B（414.56 亿）`,
          evidence: '规则 fq3-revenue-screenshot-high',
          citedSources: [],
        });
      }
    }

    if (/FQ4|第四财季|指引|outlook/i.test(sentence) && /缺失|未提供|未提及|未提取/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'medium',
        reason: 'Business Outlook 通常已给出 FQ4 营收 ±、Non-GAAP EPS ± 与毛利率指引，不应写「缺失」',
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
          '最新财报标成了 FQ2/第二财季；应使用资料中最高财季(如美光 FQ3-26，2026-06-24 发布)，旧季仅用于环比/同比',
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
    if (/等待发布|尚未发布|还未公布|即将发布|待发布/i.test(sentence) && /FQ3|第三财季/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'high',
        reason: 'FQ3-26 已于 2026-06-24 由美光官方发布，禁止写「等待/尚未发布 FQ3」',
        evidence: '规则 fq3-not-future-event',
        citedSources: [],
      });
    }

    if (/FQ2[^。\n]{0,40}(?:数据缺失|未披露|未提取|无法确认|没有数据)/i.test(sentence)) {
      issues.push({
        claim: sentence.slice(0, 200),
        severity: 'medium',
        reason: 'FQ2-26 官方业绩稿含 consolidated 营收/EPS/现金流，不应写「FQ2 数据缺失」',
        evidence: '规则 fq2-data-not-missing',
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

function extractSentences(text: string): string[] {
  return text
    .split(/(?<=[。！？\n])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10);
}

export function checkFinancialSanity(report: string): VerificationResult {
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
    const key = i.claim.slice(0, 60);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
