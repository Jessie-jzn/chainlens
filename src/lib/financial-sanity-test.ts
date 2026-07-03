// 临时脚本：验证 financial-sanity 规则。
// 跑: pnpm exec tsx src/lib/financial-sanity-test.ts

import assert from 'node:assert/strict';
import { checkFinancialSanity } from './financial-sanity';

function testFlagsAbsurdQuarterlyRevenue() {
  const report =
    'FY2026 第三财季营收600亿美元，创历史新高。[1-01·A] 管理层指引下季度收入550亿美元。[2-01·A]';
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
  const report = '公司计划 CapEx 500 亿美元扩产 HBM 产能。[3-01·C]';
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
  const report = 'FQ3-26 营收424.6亿美元，GAAP净利润90.8亿美元。[2-01·C]';
  const result = checkFinancialSanity(report);

  assert.ok(result.issuesFound >= 1, '应标记 GAAP 净利润与 consolidated 营收不匹配');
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
    '管理层指引下季度 Non-GAAP EPS 约34美元，显著高于此前预期。[2-01·C]';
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

function testFlagsWaitingForFq3() {
  const report = '公司等待发布 FQ3-26 业绩，届时将更新指引。[2-01·C]';
  const result = checkFinancialSanity(report);
  assert.ok(result.issues.some((i) => i.evidence === '规则 fq3-not-future-event'));
  console.log('[PASS] 标记「等待发布 FQ3」');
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
  testFlagsWaitingForFq3();
  testFlagsAbsurdCapex();
  console.log('\n全部通过 ✅');
}

main();
