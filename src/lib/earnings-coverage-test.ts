// 跑: pnpm exec tsx src/lib/earnings-coverage-test.ts

import assert from 'node:assert/strict';
import {
  assessEarningsEvidenceCoverage,
  formatEarningsCoverageWarning,
  isHighValueEarningsChunk,
} from './earnings-coverage';
import { isLikelyBalanceSheetWindow } from './official-content';
import type { EvidenceChunk } from './evidence';

function makeChunk(text: string): EvidenceChunk {
  return {
    sourceIndex: 1,
    chunkIndex: 1,
    evidenceId: '1-01',
    tier: 'A',
    tierReason: 'IR',
    title: 'test',
    url: 'https://investors.example.com',
    text,
    startOffset: 0,
    endOffset: text.length,
  };
}

function testDetectsBalanceSheetOnly() {
  const bs = 'Retained earnings $12.3 billion. Common stock $1.2 billion. Treasury stock.';
  assert.ok(isLikelyBalanceSheetWindow(bs));
  assert.ok(!isHighValueEarningsChunk(makeChunk(bs)));
  console.log('[PASS] 识别纯资产负债表窗口');
}

function testFullEarningsCoverage() {
  const chunks = [
    makeChunk(
      'Revenue of $41.456 billion. GAAP net income of $28.243 billion, or $24.67 per diluted share. Non-GAAP net income of $28.857 billion, or $25.11 per diluted share. Non-GAAP gross margin of approximately 84.9%. Operating cash flow of $25.388 billion. Adjusted free cash flow of $20.100 billion. Net capital expenditures were $5.288 billion.',
    ),
    makeChunk(
      'Business Outlook for the fourth quarter: net sales of $50 billion plus or minus $10 billion, GAAP EPS of $30.73 plus or minus $1, non-GAAP EPS of $31 plus or minus $1, non-GAAP gross margin of approximately 86%.',
    ),
    makeChunk(
      'Quarterly Business Unit: CMBU $13.769 billion, CDBU $11.524 billion, MCBU $11.521 billion, AEBU $4.634 billion.',
    ),
  ];

  const report = assessEarningsEvidenceCoverage(chunks);
  assert.deepEqual(report.missing, [], '完整业绩块不应缺少硬性字段');
  assert.equal(formatEarningsCoverageWarning(report), null);
  console.log('[PASS] 完整业绩 evidence 覆盖率通过');
}

function testRequiresCashFlowCapexAndSegments() {
  const report = assessEarningsEvidenceCoverage([
    makeChunk(
      'Revenue of $41.456 billion. GAAP net income of $28.243 billion, or $24.67 per diluted share. Non-GAAP net income of $28.857 billion, or $25.11 per diluted share. Non-GAAP gross margin of approximately 84.9%. Business Outlook: net sales of $50 billion plus or minus $1 billion, non-GAAP EPS of $31 plus or minus $1.',
    ),
  ]);

  assert.ok(report.missing.includes('operating_cash_flow'));
  assert.ok(report.missing.includes('adjusted_fcf'));
  assert.ok(report.missing.includes('net_capex'));
  assert.ok(report.missing.includes('business_segments'));
  assert.ok(formatEarningsCoverageWarning(report)?.includes('经营现金流'));
  console.log('[PASS] 缺现金流/CapEx/分部收入会触发硬性覆盖率告警');
}

function testWarnsBalanceSheetOnlyEvidence() {
  const report = assessEarningsEvidenceCoverage([
    makeChunk('Retained earnings and Additional paid-in capital increased.'),
    makeChunk('Common stock and Treasury stock balances.'),
  ]);

  assert.ok(report.balanceSheetOnly);
  const warning = formatEarningsCoverageWarning(report);
  assert.ok(warning?.includes('资产负债表'));
  console.log('[PASS] 纯 BS evidence 触发覆盖率告警');
}

function main() {
  testDetectsBalanceSheetOnly();
  testFullEarningsCoverage();
  testRequiresCashFlowCapexAndSegments();
  testWarnsBalanceSheetOnlyEvidence();
  console.log('\n全部通过 ✅');
}

main();
