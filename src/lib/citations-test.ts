// 临时脚本：验证 CITATION_REGEX / extractCitedClaims 对新旧 citation 格式的兼容性。
// 跑: ./node_modules/.bin/tsx src/lib/citations-test.ts

import assert from 'node:assert/strict';
import { extractCitedClaims, findUncitedFactSentences } from './citations';

// 用例 1：旧格式 [3·B] 应继续被识别为 source-level citation（chunkIndex/evidenceId 为空）
function testLegacyFormatStillWorks() {
  const report = 'SK 海力士占据 HBM 市场约 50% 份额 [3·B]。';
  const claims = extractCitedClaims(report);

  assert.equal(claims.length, 1);
  assert.equal(claims[0].citations.length, 1);
  assert.deepEqual(claims[0].citations[0], { index: 3, tier: 'B' });

  console.log('[PASS] 旧格式 [3·B] 仍能被识别，且不带 chunkIndex/evidenceId');
}

// 用例 2：新格式 [3-02·B] 应解析出 chunkIndex 与标准化的 evidenceId
function testChunkFormatParsed() {
  const report = 'HBM 主要用于 AI GPU 和高性能计算 [3-02·B]。';
  const claims = extractCitedClaims(report);

  assert.equal(claims.length, 1);
  assert.deepEqual(claims[0].citations[0], {
    index: 3,
    tier: 'B',
    chunkIndex: 2,
    evidenceId: '3-02',
  });

  console.log('[PASS] 新格式 [3-02·B] 正确解析出 chunkIndex 与 evidenceId');
}

// 用例 3：模型漏写补零（[3-2·B]）也应被容错解析，evidenceId 仍规范化成两位数
function testUnpaddedChunkIsTolerated() {
  const report = '三星和美光紧随其后 [3-2·B]。';
  const claims = extractCitedClaims(report);

  assert.equal(claims.length, 1);
  assert.deepEqual(claims[0].citations[0], {
    index: 3,
    tier: 'B',
    chunkIndex: 2,
    evidenceId: '3-02',
  });

  console.log('[PASS] 未补零的 [3-2·B] 也能容错解析，evidenceId 规范化为 3-02');
}

// 用例 4：同句多引用，新旧格式混用也要都能识别
function testMultipleCitationsInOneSentence() {
  const report = '雅克科技是国内主要的前驱体供应商 [1-01·A][3·B]。';
  const claims = extractCitedClaims(report);

  assert.equal(claims.length, 1);
  assert.equal(claims[0].citations.length, 2);
  assert.deepEqual(claims[0].citations[0], {
    index: 1,
    tier: 'A',
    chunkIndex: 1,
    evidenceId: '1-01',
  });
  assert.deepEqual(claims[0].citations[1], { index: 3, tier: 'B' });

  console.log('[PASS] 同句多引用（新+旧格式混用）都能正确识别');
}

// 用例 5：新格式的句子不应再被误判为「无 citation 的裸事实句」
function testChunkCitedSentenceIsNotFlaggedAsUncited() {
  const report = '2024 年全球 HBM 市场规模约 40 亿美元 [3-01·B]。';
  const uncited = findUncitedFactSentences(report);

  assert.equal(uncited.length, 0, '带新格式 citation 的句子不应出现在 uncited 列表');

  console.log('[PASS] 新格式 citation 句子不会被误判为无引用');
}

function testTierSuffixWithJiIsParsed() {
  const report = 'FQ3-26 营收 414.6 亿美元 [10-03·A级]。';
  const claims = extractCitedClaims(report);

  assert.equal(claims.length, 1);
  assert.deepEqual(claims[0].citations[0], {
    index: 10,
    tier: 'A',
    chunkIndex: 3,
    evidenceId: '10-03',
  });

  console.log('[PASS] [10-03·A级] 格式可解析为可点击 citation');
}

function main() {
  testLegacyFormatStillWorks();
  testChunkFormatParsed();
  testUnpaddedChunkIsTolerated();
  testMultipleCitationsInOneSentence();
  testChunkCitedSentenceIsNotFlaggedAsUncited();
  testTierSuffixWithJiIsParsed();
  console.log('\n全部通过 ✅');
}

main();
