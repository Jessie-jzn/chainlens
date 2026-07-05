// 跑: node --import tsx src/lib/financial-ledger-test.ts

import assert from 'node:assert/strict';
import { buildFinancialFactLedger, formatFinancialFactLedgerForPrompt } from './financial-ledger';
import type { FinancialFactLedger } from './financial-ledger';
import type { EvidenceChunk } from './evidence';

function makeChunk(text: string, title = 'Example Company Reports Third Quarter Fiscal 2026 Results'): EvidenceChunk {
  return {
    sourceIndex: 1,
    chunkIndex: 1,
    evidenceId: '1-01',
    tier: 'A',
    tierReason: 'Company IR',
    title,
    url: 'https://investors.example.com/results',
    text,
    startOffset: 0,
    endOffset: text.length,
  };
}

function testExtractsCoreQuarterFacts() {
  const ledger = buildFinancialFactLedger([
    makeChunk(
      'Revenue of $41.456 billion. GAAP net income of $28.243 billion, or $24.67 per diluted share. Non-GAAP net income of $28.857 billion, or $25.11 per diluted share. GAAP gross margin was 84.6%. Non-GAAP gross margin of approximately 84.9%. Operating cash flow of $25.388 billion. Adjusted free cash flow of $18.304 billion. Net capital expenditures were $7.084 billion.',
    ),
  ]);

  const metrics = new Set(ledger.facts.map((f) => f.metric));
  assert.ok(metrics.has('revenue'));
  assert.ok(metrics.has('gaap_net_income'));
  assert.ok(metrics.has('gaap_eps'));
  assert.ok(metrics.has('non_gaap_net_income'));
  assert.ok(metrics.has('non_gaap_eps'));
  assert.ok(metrics.has('gross_margin'));
  assert.ok(ledger.facts.some((f) => f.metric === 'gross_margin' && f.basis === 'GAAP' && f.value === '84.6'));
  assert.ok(ledger.facts.some((f) => f.metric === 'gross_margin' && f.basis === 'Non-GAAP' && f.value === '84.9'));
  assert.ok(metrics.has('operating_cash_flow'));
  assert.ok(metrics.has('free_cash_flow'));
  assert.ok(metrics.has('capital_expenditures'));
  assert.equal(ledger.warnings.length, 0);

  console.log('[PASS] 抽取核心季度财务事实');
}

function testExtractsGuidanceAndFormatsPrompt() {
  const ledger = buildFinancialFactLedger([
    makeChunk(
      'Business Outlook for the fourth quarter: net sales of $50 billion plus or minus $1 billion, non-GAAP EPS of $31 plus or minus $1, GAAP gross margin of approximately 85.6%, and non-GAAP gross margin of approximately 86%. Quarterly Business Unit Financial Results: Cloud Business Unit $13.769 billion, Client Business Unit $11.524 billion.',
    ),
  ]);

  const metrics = new Set(ledger.facts.map((f) => f.metric));
  assert.ok(metrics.has('guidance_revenue'));
  assert.ok(metrics.has('guidance_eps'));
  assert.ok(metrics.has('guidance_margin'));
  assert.ok(
    ledger.facts.some((f) => f.metric === 'guidance_margin' && f.basis === 'GAAP Guidance' && f.value === '85.6'),
  );
  assert.ok(
    ledger.facts.some((f) => f.metric === 'guidance_margin' && f.basis === 'Non-GAAP Guidance' && f.value === '86'),
  );

  const formatted = formatFinancialFactLedgerForPrompt(ledger);
  assert.ok(formatted.includes('Financial Fact Ledger'));
  assert.ok(formatted.includes('[1-01·A]'));

  console.log('[PASS] 抽取指引并格式化 ledger');
}

function testIgnoresNonOfficialEvidence() {
  const chunk = makeChunk('Revenue of $10 billion.');
  const ledger = buildFinancialFactLedger([{ ...chunk, tier: 'C' }]);
  assert.equal(ledger.facts.length, 0);
  console.log('[PASS] 非 A 级资料不进入 ledger');
}

function testExtractsAnnualRowsFromOfficialStatement() {
  const ledger = buildFinancialFactLedger([
    makeChunk(
      'Annual Report Form 10-K. Consolidated Statements of Operations Years ended 2025 2024 2023 Net sales 37,378 25,111 15,540 GAAP net income 8,539 778 (5,833) Non-GAAP net income 9,470 1,472 120 Gross margin 39.8% 22.4% 1.2% Net cash provided by operating activities 17,530 8,510 3,000',
      'Example Company 2025 Annual Report Form 10-K',
    ),
  ]);

  const fy25 = ledger.facts.filter((f) => f.period === 'FY25');
  assert.ok(fy25.some((f) => f.metric === 'revenue' && f.value === '$37.378B'));
  assert.ok(fy25.some((f) => f.metric === 'gaap_net_income' && f.value === '$8.539B'));
  assert.ok(fy25.some((f) => f.metric === 'non_gaap_net_income' && f.value === '$9.47B'));
  assert.ok(fy25.some((f) => f.metric === 'operating_cash_flow' && f.value === '$17.53B'));

  console.log('[PASS] 从官方年度表抽取 FY 行');
}

function testAnnualGaapDoesNotReadNonGaapRow() {
  const ledger = buildFinancialFactLedger([
    makeChunk(
      'Annual Report Form 10-K. Consolidated Statements of Operations Years ended 2025 2024 Non-GAAP net income 9,470 1,472 Net sales 37,378 25,111 GAAP net income 8,539 778',
      'Example Company 2025 Annual Report Form 10-K',
    ),
  ]);
  const fy25Gaap = ledger.facts.find((f) => f.period === 'FY25' && f.metric === 'gaap_net_income');
  const fy25NonGaap = ledger.facts.find((f) => f.period === 'FY25' && f.metric === 'non_gaap_net_income');
  assert.equal(fy25Gaap?.value, '$8.539B');
  assert.equal(fy25NonGaap?.value, '$9.47B');
  console.log('[PASS] 年度 GAAP 净利润不会误读 Non-GAAP 行');
}

function testAnnualYearsPreferStatementHeader() {
  const ledger = buildFinancialFactLedger([
    makeChunk(
      'Filed in 2026. Annual Report Form 10-K. Consolidated Statements of Operations Years ended 2025 2024 Net sales 37,378 25,111 GAAP net income 8,539 778',
      'Example Company 2025 Annual Report Form 10-K filed 2026',
    ),
  ]);
  assert.ok(ledger.facts.some((f) => f.period === 'FY25' && f.metric === 'revenue' && f.value === '$37.378B'));
  assert.ok(ledger.facts.some((f) => f.period === 'FY24' && f.metric === 'revenue' && f.value === '$25.111B'));
  assert.equal(ledger.facts.some((f) => f.period === 'FY26' && f.metric === 'revenue'), false);
  console.log('[PASS] 年度年份优先使用 statement 表头');
}

function testSeparatesPeriodEndAndSourceDate() {
  const chunk = makeChunk(
    'Fiscal Q3 2026 highlights for the quarter ended May 28, 2026. Revenue of $41.456 billion. GAAP net income of $28.243 billion, or $24.67 per diluted share.',
  );
  const ledger = buildFinancialFactLedger([chunk], new Map([[1, { date: '2026-06-24', source: 'metadata' }]]));
  const revenue = ledger.facts.find((f) => f.metric === 'revenue');
  assert.equal(revenue?.period, 'FQ3-26');
  assert.equal(revenue?.periodEndDate, 'May 28, 2026');
  assert.equal(revenue?.sourceDate, '2026-06-24');

  console.log('[PASS] 区分报告期结束日和资料发布日期');
}

function testInfersFiscalYearWithoutYearWord() {
  const ledger = buildFinancialFactLedger([
    makeChunk(
      'For fiscal 2025, net sales were $37.378 billion. GAAP net income was $8.539 billion. Operating cash flow was $17.530 billion.',
      'Example Company Fiscal 2025 Results',
    ),
  ]);
  assert.ok(ledger.facts.some((f) => f.period === 'FY25' && f.metric === 'revenue'));
  assert.ok(ledger.facts.some((f) => f.period === 'FY25' && f.metric === 'gaap_net_income'));
  console.log('[PASS] fiscal 2025 可识别为 FY25');
}

function testExtractsPeriodEndedWindowDate() {
  const ledger = buildFinancialFactLedger([
    makeChunk(
      'For the fiscal third quarter, which ended May 28, 2026, Revenue of $41.456 billion. GAAP net income of $28.243 billion.',
    ),
  ]);
  const revenue = ledger.facts.find((f) => f.metric === 'revenue');
  assert.equal(revenue?.periodEndDate, 'May 28, 2026');
  console.log('[PASS] latest earnings 证据块可抽取 quarter ended 日期');
}

function testExtractsSegmentMarginsWithoutConsolidatingThem() {
  const ledger = buildFinancialFactLedger([
    makeChunk(
      'Quarterly Business Unit Financial Results: CMBU gross margin 83% and operating margin 78%. CDBU gross margin 87% and operating margin 82%.',
    ),
  ]);

  assert.ok(ledger.facts.some((f) => f.metric === 'segment_gross_margin' && f.segment === 'CMBU'));
  assert.equal(ledger.facts.some((f) => f.metric === 'gross_margin'), false);

  console.log('[PASS] 分部毛利率不抽成 consolidated 毛利率');
}

function testExtractsDatedMarketFacts() {
  const chunk = {
    ...makeChunk('As of July 2, 2026, stock price was $976.63 and market cap was $1.23 trillion. 52-week high was $1,255.00.'),
    tier: 'C' as const,
    tierReason: 'Market data site',
  };
  const ledger = buildFinancialFactLedger([chunk], new Map([[1, { date: '2026-07-02', source: 'metadata' }]]));
  assert.ok(ledger.marketFacts.some((f) => f.metric === 'stock_price' && f.asOfDate === 'July 2, 2026'));
  assert.ok(ledger.marketFacts.some((f) => f.metric === 'market_cap' && f.value === '$1.23T'));
  assert.equal(ledger.facts.length, 0, 'C 级市场数据不能进入官方财务 facts');

  console.log('[PASS] 抽取带日期的估值/市场事实');
}

function testAnnualMatrixIgnoresNonAnnualFyFacts() {
  const ledger: FinancialFactLedger = {
    facts: [
      {
        category: 'annual_financials',
        period: 'FY25',
        metric: 'revenue',
        label: 'Revenue / net sales',
        basis: 'Consolidated',
        value: '$37.378B',
        unit: 'USD',
        evidenceId: '6-01',
        tier: 'A',
        sourceTitle: 'Annual Report',
      },
      {
        category: 'unclassified',
        period: 'FY26',
        metric: 'revenue',
        label: 'Revenue / net sales',
        basis: 'Consolidated',
        value: '$1.364B',
        unit: 'USD',
        evidenceId: '7-99',
        tier: 'A',
        sourceTitle: 'Quarterly Snippet',
      },
    ],
    marketFacts: [],
    conflicts: [],
    warnings: [],
  };
  const formatted = formatFinancialFactLedgerForPrompt(ledger);
  const annualSection = formatted.match(/Annual financial coverage:[\s\S]*?Annual table rule:/)?.[0] ?? '';
  assert.ok(annualSection.includes('FY25'));
  assert.equal(annualSection.includes('FY26'), false, '非 annual_financials 的 FY fact 不能进入年度表矩阵');
  console.log('[PASS] 年度矩阵忽略非年度 FY fact');
}

function testConflictingSourcesRemovedFromLedger() {
  const pressA = makeChunk('Revenue of $9.30 billion for the third quarter of fiscal 2026.');
  const pressB = {
    ...makeChunk('Revenue of $13.62 billion for the third quarter of fiscal 2026.'),
    sourceIndex: 2,
    evidenceId: '2-01',
    url: 'https://ir.example.com/another-release',
  };

  const ledger = buildFinancialFactLedger([pressA, pressB]);

  assert.equal(
    ledger.facts.some((f) => f.metric === 'revenue'),
    false,
    '同级官方来源营收冲突时，两个值都不能留在 ledger',
  );
  assert.equal(ledger.conflicts.length, 1);
  assert.equal(ledger.conflicts[0].metric, 'revenue');
  assert.equal(ledger.conflicts[0].candidates.length, 2);
  assert.ok(ledger.warnings.some((w) => w.includes('conflict')));

  const formatted = formatFinancialFactLedgerForPrompt(ledger);
  assert.ok(formatted.includes('Unresolved official-source conflicts'));
  assert.ok(formatted.includes('$9.3B') && formatted.includes('$13.62B'));

  console.log('[PASS] 同级官方来源冲突时数值整组移除并进入冲突表');
}

function testRoundingDifferencesAreNotConflicts() {
  const pressA = makeChunk('Revenue of $9.30 billion for the third quarter of fiscal 2026.');
  const pressB = {
    ...makeChunk('Revenue of $9,301 million for the third quarter of fiscal 2026.'),
    sourceIndex: 2,
    evidenceId: '2-01',
  };

  const ledger = buildFinancialFactLedger([pressA, pressB]);
  const revenueFacts = ledger.facts.filter((f) => f.metric === 'revenue');

  assert.equal(revenueFacts.length, 1, '四舍五入差异应去重为一条，不算冲突');
  assert.equal(ledger.conflicts.length, 0);

  console.log('[PASS] 四舍五入差异不算冲突，按最优来源去重');
}

function testSecFilingBeatsPressReleaseOnDisagreement() {
  const press = makeChunk('Revenue of $13.62 billion for the third quarter of fiscal 2026.');
  const filing = {
    ...makeChunk('Revenue of $9.30 billion for the third quarter of fiscal 2026.', 'Form 10-Q Quarterly Report Q3 FY2026'),
    sourceIndex: 3,
    evidenceId: '3-01',
    url: 'https://www.sec.gov/Archives/edgar/data/000000/form10q.htm',
  };

  const ledger = buildFinancialFactLedger([press, filing]);
  const revenueFacts = ledger.facts.filter((f) => f.metric === 'revenue');

  assert.equal(revenueFacts.length, 1);
  assert.equal(revenueFacts[0].evidenceId, '3-01', '冲突时应保留 SEC 定期报告的值');
  assert.equal(ledger.conflicts.length, 0);
  assert.ok(ledger.warnings.some((w) => w.includes('lower-precedence')));

  console.log('[PASS] SEC 定期报告优先于业绩稿裁决冲突');
}

function testAmountNormalizedToUsdMillions() {
  const ledger = buildFinancialFactLedger([
    makeChunk('Revenue of $9.30 billion. GAAP gross margin was 36.5%. GAAP net income of $1,885 million, or $1.68 per diluted share.'),
  ]);

  const revenue = ledger.facts.find((f) => f.metric === 'revenue');
  assert.ok(revenue?.amount !== undefined && Math.abs(revenue.amount - 9300) < 1, '营收 amount 应归一为百万美元');

  const margin = ledger.facts.find((f) => f.metric === 'gross_margin' && f.basis === 'GAAP');
  assert.equal(margin?.amount, 36.5);

  const eps = ledger.facts.find((f) => f.metric === 'gaap_eps');
  assert.equal(eps?.amount, 1.68);

  console.log('[PASS] amount 归一化：USD→百万美元、%→百分点、EPS→美元');
}

function testSentenceLevelPeriodAttribution() {
  // 同一份 10-Q 标题只有 "fiscal 2026"，两个 chunk 的数字各自带季度标记：
  // 期间应取自数字所在句子，而不是 chunk 级推断的 FY26，也不应互相制造假冲突。
  const chunkA = {
    ...makeChunk('Revenue of $8.709 billion for the first quarter of fiscal 2026.', 'Form 10-Q for Example INC fiscal 2026'),
    sourceIndex: 1,
    evidenceId: '1-01',
  };
  const chunkB = {
    ...makeChunk('Revenue of $9.30 billion for the second quarter of fiscal 2026.', 'Form 10-Q for Example INC fiscal 2026'),
    sourceIndex: 2,
    evidenceId: '2-01',
  };

  const ledger = buildFinancialFactLedger([chunkA, chunkB]);
  const revenueFacts = ledger.facts.filter((f) => f.metric === 'revenue');

  assert.equal(revenueFacts.length, 2, '两个季度的营收都应保留');
  assert.ok(revenueFacts.some((f) => f.period === 'FQ1-26'));
  assert.ok(revenueFacts.some((f) => f.period === 'FQ2-26'));
  assert.equal(ledger.conflicts.length, 0, '不同季度的数字不应被当成同期间冲突');

  console.log('[PASS] 期间归因取自数字所在句子，不同季度不再制造假冲突');
}

function testSegmentGarbageNamesFiltered() {
  const ledger = buildFinancialFactLedger([
    makeChunk('Compared To The Fourth Quarter Of 2025 And revenue was $13.8 billion. Cloud Business Unit delivered $13.769 billion.'),
  ]);

  const segments = ledger.facts.filter((f) => f.metric === 'segment_revenue').map((f) => f.segment);
  assert.ok(segments.includes('Cloud Business Unit'), '真实分部名应保留');
  assert.equal(
    segments.some((s) => /quarter|per|versus|^and$/i.test(s ?? '')),
    false,
    '句子片段不应被当成分部名',
  );

  console.log('[PASS] segment 垃圾名被过滤，真实分部名保留');
}

function testImplausibleValuesDropped() {
  const ledger = buildFinancialFactLedger([
    makeChunk('Gross margin was 100%. GAAP gross margin was 84.6%.'),
  ]);

  const margins = ledger.facts.filter((f) => f.metric === 'gross_margin');
  assert.ok(margins.some((f) => f.value === '84.6'), '正常毛利率应保留');
  assert.equal(margins.some((f) => f.value === '100'), false, '100% 毛利率不应入 ledger');
  assert.ok(ledger.warnings.some((w) => w.includes('Plausibility')));

  console.log('[PASS] 物理上不可能的值被合理性闸门拦截');
}

function testPromptIncludesFactIds() {
  const ledger = buildFinancialFactLedger([
    makeChunk('Revenue of $41.456 billion for the third quarter of fiscal 2026.'),
  ]);
  const formatted = formatFinancialFactLedgerForPrompt(ledger);

  assert.ok(formatted.includes('| Fact ID |'), 'ledger 表应有 Fact ID 列');
  assert.ok(formatted.includes('{{fact:revenue@FQ3-26@consolidated}}'), '行内应有可复制的占位符');
  assert.ok(formatted.includes('Placeholder rule'), '应包含占位符使用规则');

  console.log('[PASS] prompt 表包含 Fact ID 列与占位符规则');
}

function testStaleGuidanceExcludedFromCurrentGuidance() {
  const ledger: FinancialFactLedger = {
    facts: [
      {
        category: 'quarterly_latest_earnings',
        period: 'FQ3-26',
        metric: 'revenue',
        label: 'Revenue / net sales',
        basis: 'Consolidated',
        value: '$41.456B',
        unit: 'USD',
        evidenceId: '1-01',
        tier: 'A',
        sourceTitle: 'FQ3 Press Release',
      },
      {
        category: 'guidance',
        period: 'FQ1-26',
        metric: 'guidance_margin',
        label: 'GAAP guidance margin',
        basis: 'GAAP Guidance',
        value: '51.5',
        unit: '%',
        evidenceId: '8-01',
        tier: 'A',
        sourceTitle: 'Old Investor Deck',
      },
    ],
    marketFacts: [],
    conflicts: [],
    warnings: [],
  };

  const formatted = formatFinancialFactLedgerForPrompt(ledger);
  const guidanceSection = formatted.match(/Guidance facts[\s\S]*?Guidance rule/)?.[0] ?? '';
  assert.equal(guidanceSection.includes('51.5'), false, '旧季度的过期指引不应出现在当前指引矩阵');

  console.log('[PASS] 过期指引不进入当前指引矩阵');
}

function main() {
  testExtractsCoreQuarterFacts();
  testExtractsGuidanceAndFormatsPrompt();
  testIgnoresNonOfficialEvidence();
  testExtractsAnnualRowsFromOfficialStatement();
  testAnnualGaapDoesNotReadNonGaapRow();
  testAnnualYearsPreferStatementHeader();
  testSeparatesPeriodEndAndSourceDate();
  testInfersFiscalYearWithoutYearWord();
  testExtractsPeriodEndedWindowDate();
  testExtractsSegmentMarginsWithoutConsolidatingThem();
  testExtractsDatedMarketFacts();
  testAnnualMatrixIgnoresNonAnnualFyFacts();
  testConflictingSourcesRemovedFromLedger();
  testRoundingDifferencesAreNotConflicts();
  testSecFilingBeatsPressReleaseOnDisagreement();
  testAmountNormalizedToUsdMillions();
  testSentenceLevelPeriodAttribution();
  testSegmentGarbageNamesFiltered();
  testImplausibleValuesDropped();
  testStaleGuidanceExcludedFromCurrentGuidance();
  testPromptIncludesFactIds();
  console.log('\n全部通过 ✅');
}

main();
