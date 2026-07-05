// 临时脚本：验证 financial-sanity 规则。
// 跑: pnpm exec tsx src/lib/financial-sanity-test.ts

import assert from 'node:assert/strict';
import { checkFinancialSanity } from './financial-sanity';
import type { FinancialFactLedger } from './financial-ledger';

function testFlagsAbsurdQuarterlyRevenue() {
  const report =
    'FY2026 第三财季营收2500亿美元，创历史新高。[1-01·A] 管理层指引下季度收入2600亿美元。[2-01·A]';
  const result = checkFinancialSanity(report);

  assert.ok(result.issuesFound >= 1, '应标记离谱的单季/指引营收');
  assert.ok(
    result.issues.some((i) => i.severity === 'high'),
    '离谱营收应为 high severity',
  );

  console.log('[PASS] 标记异常单季/指引营收');
}

function testPassesReasonableQuarterlyRevenue() {
  const report = '第三财季 net sales 为 85 亿美元，同比大幅增长。[1-01·A]';
  const result = checkFinancialSanity(report);

  assert.equal(result.issuesFound, 0, '合理单季营收不应误报');

  console.log('[PASS] 合理单季营收通过');
}

function testFlagsAbsurdCapex() {
  const report = '公司计划 CapEx 1500 亿美元扩产产能。[3-01·C]';
  const result = checkFinancialSanity(report);

  assert.ok(result.issuesFound >= 1, '应标记离谱 CapEx');

  console.log('[PASS] 标记异常 CapEx');
}

function testPassesAiCycleQuarterlyRevenue() {
  const report =
    '截至2026年7月，最新财报为FQ3-26。营收414.56亿美元，GAAP净利润282.43亿美元，GAAP EPS 24.67美元；Non-GAAP净利润288.57亿美元，Non-GAAP EPS 25.11美元；Non-GAAP毛利率84.9%；经营现金流253.88亿美元；调整后自由现金流183.04亿美元。FQ4指引：营收500亿美元±10亿美元，Non-GAAP EPS 31美元±1美元，毛利率约86%。[1-01·A]';
  const result = checkFinancialSanity(report);

  assert.equal(result.issuesFound, 0, 'AI 周期合理单季营收不应误报');

  console.log('[PASS] AI 周期单季营收通过');
}

function testFlagsWrongGaapNetIncome() {
  const report = 'FQ3-26 营收424.6亿美元，GAAP净利润583.2亿美元。[2-01·C]';
  const result = checkFinancialSanity(report);

  assert.ok(result.issuesFound >= 1, '应标记 GAAP 净利润高于 consolidated 营收');
  console.log('[PASS] 标记 consolidated GAAP 净利润误读');
}

function testFlagsFq4GuidanceMissingClaim() {
  const report = '第七节：FQ4 指引资料中未提供。[3-01·A]';
  const result = checkFinancialSanity(report);

  assert.ok(
    result.issues.some((i) => i.evidence === '规则 fq4-guidance-missing'),
    '应提示 FQ4 指引不应写缺失',
  );
  console.log('[PASS] 标记 FQ4 指引缺失表述');
}

function testFlagsHighOutlookEps() {
  const report =
    '管理层指引下季度 Non-GAAP EPS 约600美元，显著高于此前预期。[2-01·C]';
  const result = checkFinancialSanity(report);

  assert.ok(result.issuesFound >= 1, '应标记偏高的下一财季 EPS 指引');
  assert.ok(
    result.issues.some((i) => i.reason.includes('Non-GAAP')),
    '应提示核对 Non-GAAP EPS 区间',
  );

  console.log('[PASS] 标记偏高的下一财季 EPS 指引');
}

function testFlagsLowHbmShareAsThesis() {
  const report = '美光 HBM 份额约7%，落后于 SK 海力士。[3-01·B]';
  const result = checkFinancialSanity(report);

  assert.ok(result.issuesFound >= 1, '应提示 HBM 低份额口径风险');

  console.log('[PASS] 提示 HBM 份额口径风险');
}

function testFlagsFq2AsLatestEarnings() {
  const report = '第七节最新财报为 FQ2-26，营收 238.6 亿美元。[1-01·C]';
  const result = checkFinancialSanity(report);

  assert.ok(
    result.issues.some((i) => i.evidence === '规则 latest-earnings-fq2-mislabel'),
    '应标记 FQ2 误标为最新财报',
  );
  console.log('[PASS] 标记 FQ2 误标为最新财报');
}

function testFlagsLatestEarningsFromCMedia() {
  const report = '第七节最新财报：本节数据主要来自 C 级财经媒体转述，如 Public 和 Motley Fool。[7-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 latest-earnings-c-media-source'));
  console.log('[PASS] 标记最新财报来自 C 级媒体');
}

function testFlagsWaitingForFq3() {
  const report = '官方资料中已披露最新季度业绩，但报告仍写等待发布该业绩，届时将更新指引。[2-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 published-earnings-not-future-event'));
  console.log('[PASS] 标记已披露业绩被写成未来事件');
}

function testFlagsGrossMarginAsDollarAmount() {
  const report = 'FY2025 毛利率 14,873，同比改善。[6-01·A]';
  const result = checkFinancialSanity(report);
  assert.ok(
    result.issues.some(
      (i) =>
        i.evidence === '规则 fy2025-gross-margin-format' ||
        i.evidence === '规则 gross-margin-not-dollar-amount',
    ),
  );
  console.log('[PASS] 标记毛利率误填毛利润金额');
}

function testFlagsNetCapexEstimation() {
  const report = 'FQ3净资本开支约71亿美元,以经营现金流减调整后自由现金流估算。[7-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 net-capex-no-estimation'));
  console.log('[PASS] 标记净资本开支估算');
}

function testFlagsAggressiveHbmPrice() {
  const report = 'HBM合约价格将在2027年出现数倍增长。[3-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 hbm-price-aggressive'));
  console.log('[PASS] 标记 HBM 合约价激进表述');
}

function testFlagsTableHalfFill() {
  const report = 'FY2023 净利润 155.40（资料缺失），同比改善。[6-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 table-half-fill'));
  console.log('[PASS] 标记表格半填占位');
}

function testFlagsScaContradiction() {
  const report =
    '美光与16个战略客户签订220亿美元SCA，含take-or-pay与价格底线。资料中未直接提供证据块支持上述条款。[3-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 sca-source-contradiction'));
  console.log('[PASS] 标记 SCA 来源矛盾');
}

function testFlagsStockPriceWithoutDate() {
  const report = '当前股价981.50美元，Forward PE约12倍。[8-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 stock-price-missing-date'));
  console.log('[PASS] 标记股价缺日期');
}

function testFlagsCashFlowCapexInconsistency() {
  const report =
    'FQ3-26 经营现金流253.88亿美元, 调整后自由现金流183.04亿美元, 净资本开支约1亿美元。[7-01·A]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 cash-flow-capex-inconsistent'));
  console.log('[PASS] 标记现金流等式不一致');
}

function testFlagsRevenueAsNonGaap() {
  const report = 'FQ3-26 Non-GAAP 营收为414.56亿美元, Non-GAAP EPS为25.11美元。[7-01·A]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 revenue-has-no-non-gaap'));
  console.log('[PASS] 标记营收误放 Non-GAAP 口径');
}

function testFlagsFy2025NetIncomeBlank() {
  const report = '某公司 FY2025 年度表: GAAP净利润 未列示, Non-GAAP净利润 未列示, 营收373.78亿美元。[6-01·A]';
  const result = checkFinancialSanity(report);
  assert.equal(
    result.issues.some((i) => /固定年度口径/.test(i.reason)),
    false,
    '不应依赖固定公司年度口径填空',
  );
  console.log('[PASS] 不用固定公司口径填年度净利润');
}

function makeLedger(): FinancialFactLedger {
  return {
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
        category: 'annual_financials',
        period: 'FY25',
        metric: 'gaap_net_income',
        label: 'GAAP net income',
        basis: 'GAAP',
        value: '$8.539B',
        unit: 'USD',
        evidenceId: '6-01',
        tier: 'A',
        sourceTitle: 'Annual Report',
      },
      {
        category: 'quarterly_latest_earnings',
        period: 'FQ3-26',
        metric: 'gross_margin',
        label: 'GAAP gross margin',
        basis: 'GAAP',
        value: '84.6',
        unit: '%',
        evidenceId: '7-01',
        tier: 'A',
        sourceTitle: 'Quarterly Results',
        periodEndDate: 'May 28, 2026',
        sourceDate: '2026-06-24',
        sourceDateKind: 'metadata',
      },
      {
        category: 'quarterly_latest_earnings',
        period: 'FQ3-26',
        metric: 'gross_margin',
        label: 'Non-GAAP gross margin',
        basis: 'Non-GAAP',
        value: '84.9',
        unit: '%',
        evidenceId: '7-01',
        tier: 'A',
        sourceTitle: 'Quarterly Results',
        periodEndDate: 'May 28, 2026',
        sourceDate: '2026-06-24',
        sourceDateKind: 'metadata',
      },
      {
        category: 'guidance',
        period: 'FQ3-26',
        metric: 'guidance_revenue',
        label: 'Guidance revenue',
        basis: 'Guidance',
        value: '$50B',
        unit: 'USD',
        evidenceId: '7-02',
        tier: 'A',
        sourceTitle: 'Quarterly Results',
      },
      {
        category: 'guidance',
        period: 'FQ3-26',
        metric: 'guidance_margin',
        label: 'GAAP guidance margin',
        basis: 'GAAP Guidance',
        value: '85.6',
        unit: '%',
        evidenceId: '7-02',
        tier: 'A',
        sourceTitle: 'Quarterly Results',
      },
      {
        category: 'guidance',
        period: 'FQ3-26',
        metric: 'guidance_margin',
        label: 'Non-GAAP guidance margin',
        basis: 'Non-GAAP Guidance',
        value: '86',
        unit: '%',
        evidenceId: '7-02',
        tier: 'A',
        sourceTitle: 'Quarterly Results',
      },
    ],
    marketFacts: [],
    conflicts: [],
    warnings: [],
  };
}

function testFlagsLedgerAnnualBlankWhenValueExists() {
  const report = 'FY2025 年度表中，GAAP净利润 未列示，营收 373.78 亿美元。[6-01·A]';
  const result = checkFinancialSanity(report, makeLedger());
  assert.ok(result.issues.some((i) => /Financial Fact Ledger/.test(i.reason)));
  console.log('[PASS] ledger 有年度值时标记年度表留空');
}

function testFlagsLedgerAnnualRevenueMismatch() {
  const report = '## 六、财务表现(近三年)\n| 财年 | 营收(亿美元) | GAAP净利润(亿美元) |\n| FY2025 | 13.643 | 85.39 |';
  const result = checkFinancialSanity(report, makeLedger());
  assert.ok(result.issues.some((i) => /annual_financials ledger 值/.test(i.reason)));
  console.log('[PASS] 标记年度表营收与 annual ledger 冲突');
}

function testFlagsNonAnnualFyInAnnualTable() {
  const ledger = makeLedger();
  ledger.facts.push({
    category: 'unclassified',
    period: 'FY26',
    metric: 'revenue',
    label: 'Revenue / net sales',
    basis: 'Consolidated',
    value: '$13.643B',
    unit: 'USD',
    evidenceId: '7-03',
    tier: 'A',
    sourceTitle: 'Quarterly Results',
  });
  const report = '## 六、财务表现(近三年)\nFY2026 全年营收 136.43 亿美元，净利润未列示。[7-03·A]';
  const result = checkFinancialSanity(report, ledger);
  assert.ok(result.issues.some((i) => /未出现在 annual_financials ledger/.test(i.reason)));
  console.log('[PASS] 标记非 annual ledger 的 FY 被写入年度表');
}

function testFlagsLedgerGrossMarginMismatch() {
  const report = '第七节最新财报 FQ3-26：公司 Non-GAAP毛利率83%。[7-01·A]';
  const result = checkFinancialSanity(report, makeLedger());
  assert.ok(result.issues.some((i) => /Non-GAAP 毛利率应使用 ledger/.test(i.reason)));
  console.log('[PASS] 标记 latest consolidated 毛利率与 ledger 冲突');
}

function testPassesLedgerNonGaapGrossMargin() {
  const report = '第七节最新财报 FQ3-26：公司 Non-GAAP毛利率84.9%。[7-01·A]';
  const result = checkFinancialSanity(report, makeLedger());
  assert.equal(result.issues.some((i) => /毛利率应使用 ledger/.test(i.reason)), false);
  console.log('[PASS] Non-GAAP 毛利率按 Non-GAAP ledger 校验');
}

function testFlagsGuidanceGaapMarginMismatch() {
  const report = 'FQ4指引：GAAP毛利率约86%，Non-GAAP毛利率约86%。[7-02·A]';
  const result = checkFinancialSanity(report, makeLedger());
  assert.ok(result.issues.some((i) => /指引 GAAP 毛利率/.test(i.reason)));
  console.log('[PASS] 标记 FQ4 指引 GAAP 毛利率口径错误');
}

function testFlagsPeriodEndAsReleaseDate() {
  const report = '第七节最新财报 FQ3-26，截至2026年6月24日，公司业绩强劲。[7-01·A]';
  const result = checkFinancialSanity(report, makeLedger());
  assert.ok(result.issues.some((i) => /报告期结束日/.test(i.reason)));
  console.log('[PASS] 标记把发布日写成报告期截至日');
}

function testFlagsValuationHighDateConflict() {
  const report = '## 八、估值与机构观点\n股价接近历史高点818.67美元，52周高点1255美元，Forward PE约20倍。[8-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 valuation-high-date-inconsistent'));
  console.log('[PASS] 标记估值高点日期/口径冲突');
}

function testFlagsCTierPreciseValuationPoint() {
  const report = '## 八、估值与机构观点\n当前股价976.63美元，市值12300.00亿美元，Forward PE 20.25倍。[8-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 valuation-c-tier-precise-point'));
  console.log('[PASS] 标记 C 级估值精确点结论');
}

function makeConflictLedger(): FinancialFactLedger {
  return {
    facts: [],
    marketFacts: [],
    conflicts: [
      {
        period: 'FQ3-26',
        metric: 'revenue',
        label: 'Revenue / net sales',
        basis: 'Consolidated',
        candidates: [
          { value: '$9.3B', unit: 'USD', evidenceId: '1-01', tier: 'A', sourceTitle: 'Press Release A' },
          { value: '$13.62B', unit: 'USD', evidenceId: '2-01', tier: 'A', sourceTitle: 'Press Release B' },
        ],
      },
    ],
    warnings: [],
  };
}

function testFlagsConflictedValueUsage() {
  const report = 'FQ3-26 公司营收为 136.2 亿美元，环境持续向好。[2-01·A]';
  const result = checkFinancialSanity(report, makeConflictLedger());
  assert.ok(
    result.issues.some((i) => i.evidence === '规则 conflicted-value-used' && /13\.62/.test(i.reason)),
    '报告使用了官方来源冲突的数值，应被标记',
  );
  console.log('[PASS] 标记报告使用了冲突表中的数值');
}

function testFlagsUnledgeredRevenue() {
  // makeLedger 只有 FY25 营收 $37.378B（373.78 亿美元），93.0 亿美元不在白名单
  const report = '最新财季公司营收 93.0 亿美元，表现强劲。[7-01·A]';
  const result = checkFinancialSanity(report, makeLedger());
  assert.ok(
    result.issues.some((i) => i.evidence === '规则 unledgered-financial-number:revenue'),
    '不在 ledger 白名单中的营收数字应被标记',
  );
  console.log('[PASS] 标记不在 ledger 白名单中的核心财务数字');
}

function testPassesLedgerWhitelistedRevenue() {
  const report = 'FY25 全年营收 373.8 亿美元，同比稳健。[6-01·A]';
  const result = checkFinancialSanity(report, makeLedger());
  assert.equal(
    result.issues.some((i) => String(i.evidence).startsWith('规则 unledgered-financial-number')),
    false,
    '与 ledger 一致（容差内）的数字不应误报',
  );
  console.log('[PASS] 白名单内数字（容差内）不误报');
}

function testSkipsPriorPeriodComparisons() {
  const report = '公司营收较上季度的 80.5 亿美元有所增长。[7-01·A]';
  const result = checkFinancialSanity(report, makeLedger());
  assert.equal(
    result.issues.some((i) => String(i.evidence).startsWith('规则 unledgered-financial-number')),
    false,
    '上期对比句中的官方对比数字不应误报',
  );
  console.log('[PASS] 上期对比句不参与白名单审计');
}

function testFlagsUnrenderedPlaceholder() {
  const report = '最新财季营收 {{fact:revenue@FQ3-26@consolidated}}，表现强劲。';
  const result = checkFinancialSanity(report);
  assert.ok(
    result.issues.some((i) => i.evidence === '规则 unrendered-fact-placeholder'),
    '未被渲染的占位符应标 high',
  );
  console.log('[PASS] 未渲染占位符被标记');
}

function testFlagsUnknownFactIdMarker() {
  const report = '净利润 ⚠️[未收录事实:gaap_net_income@FQ9-99] 创历史新高。';
  const result = checkFinancialSanity(report);
  assert.ok(
    result.issues.some((i) => i.evidence === '规则 unknown-fact-id'),
    '未收录事实标记应标 high',
  );
  console.log('[PASS] 未收录事实 ID 标记被标记');
}

function main() {
  testFlagsAbsurdQuarterlyRevenue();
  testPassesReasonableQuarterlyRevenue();
  testPassesAiCycleQuarterlyRevenue();
  testFlagsWrongGaapNetIncome();
  testFlagsFq4GuidanceMissingClaim();
  testFlagsHighOutlookEps();
  testFlagsLowHbmShareAsThesis();
  testFlagsFq2AsLatestEarnings();
  testFlagsLatestEarningsFromCMedia();
  testFlagsWaitingForFq3();
  testFlagsGrossMarginAsDollarAmount();
  testFlagsNetCapexEstimation();
  testFlagsAggressiveHbmPrice();
  testFlagsTableHalfFill();
  testFlagsScaContradiction();
  testFlagsStockPriceWithoutDate();
  testFlagsCashFlowCapexInconsistency();
  testFlagsRevenueAsNonGaap();
  testFlagsFy2025NetIncomeBlank();
  testFlagsLedgerAnnualBlankWhenValueExists();
  testFlagsLedgerAnnualRevenueMismatch();
  testFlagsNonAnnualFyInAnnualTable();
  testFlagsLedgerGrossMarginMismatch();
  testPassesLedgerNonGaapGrossMargin();
  testFlagsGuidanceGaapMarginMismatch();
  testFlagsPeriodEndAsReleaseDate();
  testFlagsValuationHighDateConflict();
  testFlagsCTierPreciseValuationPoint();
  testFlagsAbsurdCapex();
  testFlagsConflictedValueUsage();
  testFlagsUnledgeredRevenue();
  testPassesLedgerWhitelistedRevenue();
  testSkipsPriorPeriodComparisons();
  testFlagsUnrenderedPlaceholder();
  testFlagsUnknownFactIdMarker();
  console.log('\n全部通过 ✅');
}

main();
