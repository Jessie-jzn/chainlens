import { completeLLM, resolveGraderProvider } from './llm';
import {
  extractCitedClaims,
  extractKeywords,
  findUncitedFactSentences,
  pickSampleClaims,
  type CitedClaim,
} from './citations';
import { truncateSourceForPrompt } from './source-truncate';
import type { Tier } from './grader';
import type { EvidenceChunk } from './evidence';

export type VerificationIssue = {
  claim: string;
  severity: 'high' | 'medium' | 'low';
  reason: string;
  evidence: string;
  citedSources: number[]; // sourceIndex，向后兼容旧格式引用
  citedEvidence?: string[]; // evidenceId（如 "3-02"），只有 chunk-level 引用才有
};

export type VerificationResult = {
  totalChecked: number;
  issuesFound: number;
  issues: VerificationIssue[];
  summary: string;
  mode?: 'quick' | 'deep';
};

export type VerifySource = {
  globalIndex: number;
  tier: Tier;
  tierReason: string;
  title: string;
  url: string;
  content: string;
  publishedDate?: string;
  dateInfo?: { date: string; source: string };
};

const SAMPLE_SIZE = 5;
const DEEP_MAX_SOFT_CLAIMS = 25;
const BATCH_SIZE = 5;
const MAX_ISSUES = 15;

const HARD_FACT_PATTERN =
  /\d|%|\$|¥|￥|20\d{2}|FY\s*20\d{2}|Q[1-4]|EPS|PE|PB|毛利率|营收|收入|净利润|市值|guidance|outlook|revenue|income|margin|cash flow|customer|客户|供应商/i;

// ── 默认核查：citation 完整性（无 LLM）────────────────────────────
export function checkCitationIntegrity(
  report: string,
  sources: VerifySource[],
  evidenceChunks: EvidenceChunk[] = [],
): VerificationResult {
  const sourceMap = new Map(sources.map((s) => [s.globalIndex, s]));
  const evidenceMap = new Map(evidenceChunks.map((chunk) => [chunk.evidenceId, chunk]));
  const claims = extractCitedClaims(report);
  const uncited = findUncitedFactSentences(report);
  const issues: VerificationIssue[] = [];

  for (const claim of claims) {
    for (const cite of claim.citations) {
      if (cite.evidenceId) {
        const chunk = evidenceMap.get(cite.evidenceId);
        if (!chunk) {
          issues.push({
            claim: claim.text,
            severity: 'high',
            reason: `引用了不存在的证据块 [${cite.evidenceId}]`,
            evidence: '证据块列表中无此编号',
            citedSources: [cite.index],
            citedEvidence: [cite.evidenceId],
          });
        } else if (chunk.tier !== cite.tier) {
          issues.push({
            claim: claim.text,
            severity: 'medium',
            reason: `等级标注不符：报告 [${cite.evidenceId}·${cite.tier}]，实际 ${chunk.tier} 级`,
            evidence: chunk.tierReason,
            citedSources: [cite.index],
            citedEvidence: [cite.evidenceId],
          });
        }
        continue;
      }

      const src = sourceMap.get(cite.index);
      if (!src) {
        issues.push({
          claim: claim.text,
          severity: 'high',
          reason: `引用了不存在的来源 [${cite.index}]`,
          evidence: '资料列表中无此序号',
          citedSources: [cite.index],
        });
      } else if (src.tier !== cite.tier) {
        issues.push({
          claim: claim.text,
          severity: 'medium',
          reason: `等级标注不符：报告 [${cite.index}·${cite.tier}]，实际 ${src.tier} 级`,
          evidence: src.tierReason,
          citedSources: [cite.index],
        });
      }
    }
  }

  for (const sent of uncited) {
    issues.push({
      claim: sent,
      severity: 'medium',
      reason: '含具体数字/比例但无 citation 标注',
      evidence: '未标注来源',
      citedSources: [],
    });
  }

  const totalChecked = claims.length + uncited.length;
  return {
    totalChecked,
    issuesFound: issues.length,
    issues: issues.slice(0, MAX_ISSUES),
    summary:
      issues.length === 0
        ? `citation 完整性通过（${claims.length} 条标注句）`
        : `citation 完整性发现 ${issues.length} 处问题`,
    mode: 'quick',
  };
}

// ── 默认核查：抽样 LLM 核查（只看标注句 + 其引用的来源）────────────
export async function sampleVerifyReport(
  report: string,
  sources: VerifySource[],
  evidenceChunks: EvidenceChunk[] = [],
): Promise<VerificationResult> {
  const allClaims = extractCitedClaims(report);
  const selected = pickQuickVerificationClaims(allClaims);

  if (selected.length === 0) {
    return {
      totalChecked: 0,
      issuesFound: 0,
      issues: [],
      summary: '无带 citation 的句子可抽样',
      mode: 'quick',
    };
  }

  const issues = await verifyClaimsInBatches(selected, sources, evidenceChunks);
  const selectedHardCount = selected.filter(isHardFactClaim).length;
  const totalHardCount = allClaims.filter(isHardFactClaim).length;
  const totalSoftCount = Math.max(allClaims.length - totalHardCount, 0);
  return {
    totalChecked: selected.length,
    issuesFound: issues.length,
    issues,
    summary: `硬事实全量核查 ${selectedHardCount}/${totalHardCount} 条 + 定性抽样 ${
      selected.length - selectedHardCount
    }/${totalSoftCount} 条`,
    mode: 'quick',
  };
}

// ── 深度核查：用户主动触发，分批核查所有标注句 ────────────────────
export async function deepVerifyReport(
  report: string,
  sources: VerifySource[],
  evidenceChunks: EvidenceChunk[] = [],
): Promise<VerificationResult> {
  const allClaims = extractCitedClaims(report);
  const capped = pickDeepVerificationClaims(allClaims);

  if (capped.length === 0) {
    return {
      totalChecked: 0,
      issuesFound: 0,
      issues: [],
      summary: '报告中无带 citation 的句子',
      mode: 'deep',
    };
  }

  const allIssues = await verifyClaimsInBatches(capped, sources, evidenceChunks);

  const deduped = dedupeIssues(allIssues).slice(0, MAX_ISSUES);
  const checkedHardCount = capped.filter(isHardFactClaim).length;
  const totalHardCount = allClaims.filter(isHardFactClaim).length;
  const checkedSoftCount = capped.length - checkedHardCount;
  return {
    totalChecked: capped.length,
    issuesFound: deduped.length,
    issues: deduped,
    summary:
      deduped.length === 0
        ? `深度核查硬事实 ${checkedHardCount}/${totalHardCount} 条 + 定性事实 ${checkedSoftCount} 条，均在引用资料中找到依据`
        : `深度核查硬事实 ${checkedHardCount}/${totalHardCount} 条 + 定性事实 ${checkedSoftCount} 条，发现 ${deduped.length} 处可疑`,
    mode: 'deep',
  };
}

// 合并 quick 阶段的多步结果
export function mergeVerificationResults(...results: VerificationResult[]): VerificationResult {
  const issues = dedupeIssues(results.flatMap((r) => r.issues)).slice(0, MAX_ISSUES);
  const totalChecked = results.reduce((sum, r) => sum + r.totalChecked, 0);
  const summary = results
    .map((r) => r.summary)
    .filter(Boolean)
    .join('；');

  return {
    totalChecked,
    issuesFound: issues.length,
    issues,
    summary,
    mode: 'quick',
  };
}

function isHardFactClaim(claim: CitedClaim): boolean {
  return HARD_FACT_PATTERN.test(claim.text);
}

function dedupeClaims(claims: CitedClaim[]): CitedClaim[] {
  const seen = new Set<string>();
  return claims.filter((claim) => {
    const key = claim.text;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function pickQuickVerificationClaims(claims: CitedClaim[]): CitedClaim[] {
  const hard = claims.filter(isHardFactClaim);
  const soft = claims.filter((claim) => !isHardFactClaim(claim));
  return dedupeClaims([...hard, ...pickSampleClaims(soft, SAMPLE_SIZE)]);
}

function pickDeepVerificationClaims(claims: CitedClaim[]): CitedClaim[] {
  const hard = claims.filter(isHardFactClaim);
  const soft = claims.filter((claim) => !isHardFactClaim(claim)).slice(0, DEEP_MAX_SOFT_CLAIMS);
  return dedupeClaims([...hard, ...soft]);
}

async function verifyClaimsInBatches(
  claims: CitedClaim[],
  sources: VerifySource[],
  evidenceChunks: EvidenceChunk[] = [],
): Promise<VerificationIssue[]> {
  const allIssues: VerificationIssue[] = [];
  for (let i = 0; i < claims.length; i += BATCH_SIZE) {
    const batch = claims.slice(i, i + BATCH_SIZE);
    const batchIssues = await verifyClaimsWithLLM(batch, sources, evidenceChunks);
    allIssues.push(...batchIssues);
  }
  return dedupeIssues(allIssues).slice(0, MAX_ISSUES);
}

// ── 内部：按 claim 只取引用来源的截断摘要，纯 JSON LLM 核查 ─────
async function verifyClaimsWithLLM(
  claims: CitedClaim[],
  sources: VerifySource[],
  evidenceChunks: EvidenceChunk[] = [],
): Promise<VerificationIssue[]> {
  if (claims.length === 0) return [];

  const sourceMap = new Map(sources.map((s) => [s.globalIndex, s]));
  const evidenceMap = new Map(evidenceChunks.map((chunk) => [chunk.evidenceId, chunk]));
  const keywords = extractKeywords(claims.map((c) => c.text).join(' '));
  const blocks: string[] = [];
  const addedEvidence = new Set<string>();
  const addedLegacySources = new Set<number>();

  for (const claim of claims) {
    for (const cite of claim.citations) {
      if (cite.evidenceId) {
        if (addedEvidence.has(cite.evidenceId)) continue;
        addedEvidence.add(cite.evidenceId);

        const chunk = evidenceMap.get(cite.evidenceId);
        if (!chunk) {
          blocks.push(`[${cite.evidenceId}] （证据块不存在）`);
          continue;
        }

        blocks.push(`[${chunk.evidenceId} · ${chunk.tier}级 · ${chunk.tierReason}]
标题: ${chunk.title}
URL: ${chunk.url}
证据: ${chunk.text}`);
        continue;
      }

      if (addedLegacySources.has(cite.index)) continue;
      addedLegacySources.add(cite.index);

      const s = sourceMap.get(cite.index);
      if (!s) {
        blocks.push(`[${cite.index}] （资料中不存在）`);
        continue;
      }
      blocks.push(
        `[${cite.index} · ${s.tier}级 · ${s.tierReason}]\n${truncateSourceForPrompt(s, { keywords, maxChars: 700 })}`,
      );
    }
  }

  const sourceBlocks = blocks.join('\n\n');

  const claimsBlock = claims
    .map(
      (c, i) =>
        `${i + 1}. "${c.text}" → 引用 [${c.citations
          .map((x) => `${x.evidenceId ?? x.index}·${x.tier}`)
          .join(', ')}]`,
    )
    .join('\n');

  const prompt = `对照下方资料，做"事实原子级别"核查。不要只判断语义方向是否接近。

核查步骤（必须在内部完成）：
1. 先把每条报告句子拆成原子事实。每个原子事实尽量包含:
   - subject: 主体/公司/产品/客户/供应商/期间
   - metric: 指标或关系，例如收入、净利润、占比、EPS、客户集中度、供应关系
   - value: 数值/百分比/日期/名称/评级/方向
   - unit: 单位，例如美元、亿元、%、bps、股、年、季度
   - period: 年份、季度、截至日期或口径
2. 只用该句引用的证据块/来源逐字段比对这些原子事实。
3. 数字、单位、期间、主体、机构名、客户名、产品名必须精确匹配。方向相近但字段不一致也算问题。
4. 报告把"预测/估算/据报道"写成确定事实，或把 C 级/二手信息包装成官方披露，也算问题。
5. 来源只支持更宽泛描述、不能支持具体数值/名称/期间时，severity: medium。
6. 来源完全找不到对应原子事实，或关键数字/单位/主体/日期错误，severity: high。
7. 只看资料，不用训练知识。不要因为你知道背景知识就放行。

待核查（${claims.length} 条）：
${claimsBlock}

可用资料（仅上述句子引用的证据块/来源）：
${sourceBlocks}

只输出 JSON 对象，不要 markdown 代码块，不要任何解释文字：
{"totalChecked":${claims.length},"issues":[{"claim":"报告原句","severity":"high","reason":"指出哪个原子事实的 subject/metric/value/unit/period 不匹配","evidence":"原文摘录或未找到","citedSources":[1]}],"summary":"一句话"}`;

  const raw = await completeLLM(
    [
      {
        role: 'system',
        content:
          '你是严格的金融事实核查员。你必须逐字段比对数字、单位、日期、主体、机构名和口径。只输出合法 JSON 对象，issues 最多 10 条。',
      },
      { role: 'user', content: prompt },
    ],
    resolveGraderProvider(),
    { temperature: 0.1, responseFormat: 'json' },
  );

  const parsedIssues = extractAndParse(raw).issues;
  const claimByText = new Map(claims.map((c) => [c.text, c]));

  // LLM 自己回显的 citedSources 不够可靠（JSON schema 也没有 evidenceId 字段）。
  // 这里用我们已经从报告里解析出的真实 citation 覆盖它，顺带补上 chunk 级的 citedEvidence。
  return parsedIssues.map((issue) => {
    const original = claimByText.get(issue.claim);
    if (!original) return issue;

    const citedEvidence = original.citations
      .map((c) => c.evidenceId)
      .filter((id): id is string => Boolean(id));

    return {
      ...issue,
      citedSources: original.citations.map((c) => c.index),
      ...(citedEvidence.length > 0 ? { citedEvidence } : {}),
    };
  });
}

function dedupeIssues(issues: VerificationIssue[]): VerificationIssue[] {
  const seen = new Set<string>();
  const order = { high: 0, medium: 1, low: 2 };
  return issues
    .filter((i) => {
      const key = i.claim.slice(0, 80);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => order[a.severity] - order[b.severity]);
}

function extractAndParse(raw: string): VerificationResult {
  const trimmed = raw.trim();
  let jsonStr = trimmed;

  if (!trimmed.startsWith('{')) {
    const block = trimmed.match(/```json\s*([\s\S]*?)\s*```/);
    if (block) {
      jsonStr = block[1].trim();
    } else {
      const obj = trimmed.match(/\{[\s\S]*"issues"[\s\S]*\}/);
      if (obj) jsonStr = obj[0];
    }
  }

  let parsed = tryParse(jsonStr);
  if (!parsed) parsed = tryParse(repairJson(jsonStr));

  if (!parsed) {
    return {
      totalChecked: 0,
      issuesFound: 0,
      issues: [],
      summary: `核查 JSON 解析失败：${jsonStr.slice(0, 120)}`,
    };
  }

  const issues: VerificationIssue[] = (Array.isArray(parsed.issues) ? parsed.issues : [])
    .filter(
      (i: Partial<VerificationIssue>) =>
        typeof i.claim === 'string' &&
        typeof i.severity === 'string' &&
        ['high', 'medium', 'low'].includes(i.severity),
    )
    .map((i: Partial<VerificationIssue>) => ({
      claim: i.claim as string,
      severity: i.severity as VerificationIssue['severity'],
      reason: i.reason || '',
      evidence: i.evidence || '未提供',
      citedSources: Array.isArray(i.citedSources) ? i.citedSources : [],
    }));

  return {
    totalChecked: typeof parsed.totalChecked === 'number' ? parsed.totalChecked : 0,
    issuesFound: issues.length,
    issues,
    summary: typeof parsed.summary === 'string' ? parsed.summary : '',
  };
}

function tryParse(str: string): Record<string, unknown> | null {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

function repairJson(str: string): string {
  let s = str.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  s = s.replace(/,(\s*[\]}])/g, '$1');

  let depth = 0;
  let arrDepth = 0;
  let inString = false;
  let escape = false;

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === '\\') {
      escape = true;
      continue;
    }
    if (c === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '[') arrDepth++;
    else if (c === ']') arrDepth--;
  }

  if (inString) s += '"';
  while (arrDepth > 0) {
    s += ']';
    arrDepth--;
  }
  while (depth > 0) {
    s += '}';
    depth--;
  }

  return s;
}
