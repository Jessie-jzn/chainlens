// 临时脚本：验证 splitEvidenceChunks / evidenceId 工具函数的正确性。
// 跑: pnpm exec tsx src/lib/evidence-test.ts

import assert from 'node:assert/strict';
import {
  splitEvidenceChunks,
  capTotalEvidenceChunks,
  formatEvidenceId,
  parseEvidenceId,
  type EvidenceChunk,
  type EvidenceSourceInput,
} from './evidence';

function makeSource(overrides: Partial<EvidenceSourceInput> = {}): EvidenceSourceInput {
  return {
    sourceIndex: 3,
    tier: 'B',
    tierReason: '路透',
    title: 'HBM 供需分析',
    url: 'https://example.com/hbm',
    content: '',
    ...overrides,
  };
}

// 用例 1：长资料应切成 2 个 chunk，编号、tier、evidenceId 都正确
function testLongContentSplitsIntoTwoChunks() {
  const content = [
    'HBM 主要用于 AI GPU 和高性能计算。',
    '2024 年全球 HBM 市场规模约 40 亿美元。',
    'SK 海力士占据约 50% 的市场份额。',
    '三星和美光紧随其后。',
    '上游材料包括前驱体和 TSV 工艺。',
    '雅克科技是国内主要的前驱体供应商。',
    '联瑞新材提供环氧塑封料。',
    'TSV 工艺成本占比约 30%。',
  ].join('');

  const chunks = splitEvidenceChunks(makeSource({ content }));

  assert.equal(chunks.length, 2, '默认每条 source 最多 2 个 chunk');
  assert.equal(chunks[0].evidenceId, '3-01');
  assert.equal(chunks[1].evidenceId, '3-02');
  assert.equal(chunks[0].chunkIndex, 1);
  assert.equal(chunks[1].chunkIndex, 2);
  assert.equal(chunks[0].sourceIndex, 3);
  assert.equal(chunks[0].tier, 'B');
  assert.equal(chunks[0].tierReason, '路透');
  assert.ok(chunks[0].text.includes('AI GPU'), '第一块应包含前 4 句');
  assert.ok(chunks[1].text.includes('TSV 工艺成本占比'), '第二块应包含后续句子');
  assert.ok(chunks[1].endOffset > chunks[0].endOffset, 'offset 应单调递增');

  console.log('[PASS] 长资料切成 2 个 chunk，编号/字段均正确');
}

// 用例 2：短资料（句子数 < sentencesPerChunk）只生成 3-01，不应产出空的第二块
function testShortContentOnlyProducesOneChunk() {
  const chunks = splitEvidenceChunks(
    makeSource({ sourceIndex: 5, content: 'HBM 是一种 3D 堆叠 DRAM 技术。' }),
  );

  assert.equal(chunks.length, 1, '短资料只应生成 1 个 chunk');
  assert.equal(chunks[0].evidenceId, '5-01');

  console.log('[PASS] 短资料只生成 5-01，不会补出空块');
}

// 用例 3：单个 chunk 超过 maxChunkChars 时应硬截断并加省略号
function testChunkTruncatesAtMaxChars() {
  const longSentence = `很长的一句话${'内容'.repeat(300)}。`;
  const chunks = splitEvidenceChunks(makeSource({ content: longSentence }), {
    maxChunkChars: 50,
  });

  assert.equal(chunks.length, 1);
  assert.ok(chunks[0].text.length <= 51, '超长文本应被截断到 maxChunkChars 左右');
  assert.ok(chunks[0].text.endsWith('…'), '截断后应以省略号结尾');

  console.log('[PASS] 超长 chunk 被正确截断');
}

// 用例 4：空内容不应产出任何 chunk。
// 注意：splitEvidenceChunks 本身不负责按 tier 过滤 D 级资料，
// D 级不进 prompt / 不切块的逻辑应该在 planner.ts 调用本函数之前完成。
function testEmptyContentProducesNoChunks() {
  const chunks = splitEvidenceChunks(makeSource({ content: '   ' }));
  assert.equal(chunks.length, 0, '空内容不应生成 chunk');

  console.log('[PASS] 空内容不产出 chunk');
}

// 用例 5：offset 应精确对应原文中的真实位置，不受 join(' ') 拼接空格影响
function testOffsetsMatchOriginalContentPositions() {
  const sentences = [
    '第一句证据内容。',
    '第二句证据内容。',
    '第三句证据内容。',
    '第四句证据内容。',
    '第五句证据内容。',
  ];
  const content = sentences.join('');

  const chunks = splitEvidenceChunks(makeSource({ sourceIndex: 9, content }));

  const expectedFirstChunkEnd = sentences.slice(0, 4).join('').length;
  assert.equal(chunks[0].startOffset, 0);
  assert.equal(
    chunks[0].endOffset,
    expectedFirstChunkEnd,
    'endOffset 应精确落在第 4 句结尾，不应被 join(\' \') 插入的空格拖偏',
  );

  const expectedSecondChunkStart = sentences.slice(0, 4).join('').length;
  assert.equal(chunks[1].startOffset, expectedSecondChunkStart);

  console.log('[PASS] offset 精确对应原文位置，不受句子拼接空格影响');
}

// 用例 6：evidenceId 的格式化与解析要能互相还原
function testEvidenceIdRoundTrip() {
  assert.equal(formatEvidenceId(3, 2), '3-02');
  assert.equal(formatEvidenceId(12, 9), '12-09');

  assert.deepEqual(parseEvidenceId('3-02'), { sourceIndex: 3, chunkIndex: 2 });
  assert.deepEqual(parseEvidenceId('12-09'), { sourceIndex: 12, chunkIndex: 9 });
  assert.equal(parseEvidenceId('3·B'), null, '旧格式（无 chunk 号）应解析失败');
  assert.equal(parseEvidenceId('3-2'), null, 'chunk 号必须两位数，单数字应拒绝，避免格式不统一');
  assert.equal(parseEvidenceId('abc'), null);

  console.log('[PASS] evidenceId 格式化/解析可互相还原，且能识别非法输入');
}

// 用例 7：未超过总量上限时应原样返回，不做任何裁剪
function testCapReturnsAllWhenUnderLimit() {
  const chunks = makeChunks(10);
  const result = capTotalEvidenceChunks(chunks, 30);

  assert.equal(result.length, 10, '未超过上限时不应裁剪');
  assert.deepEqual(
    result.map((c) => c.evidenceId),
    chunks.map((c) => c.evidenceId),
    '顺序也应保持不变',
  );

  console.log('[PASS] 未超过总量上限时原样返回');
}

// 用例 8：超过总量上限时应按 tier 优先级裁剪（A 全保留，同级内按原顺序保留前面的）
function testCapPrioritizesHigherTier() {
  // 10 个 C 级 + 5 个 A 级 + 5 个 B 级，共 20 个，上限设为 8
  const chunks = [
    ...makeChunks(10, 'C', 1),
    ...makeChunks(5, 'A', 11),
    ...makeChunks(5, 'B', 21),
  ];
  const result = capTotalEvidenceChunks(chunks, 8);

  assert.equal(result.length, 8, '裁剪后应恰好等于上限');
  const tiers = result.map((c) => c.tier);
  assert.equal(tiers.filter((t) => t === 'A').length, 5, 'A 级应全部保留');
  assert.equal(tiers.filter((t) => t === 'B').length, 3, 'B 级补足剩余 3 个名额');
  assert.equal(tiers.filter((t) => t === 'C').length, 0, 'C 级在名额用完后应被裁掉');
  // B 级里应保留 sourceIndex 靠前（原顺序更早出现）的那几个
  assert.deepEqual(
    result.filter((c) => c.tier === 'B').map((c) => c.sourceIndex),
    [21, 22, 23],
    '同级内应按原始出现顺序保留靠前的',
  );

  console.log('[PASS] 超过总量上限时按 tier 优先级裁剪，同级保序');
}

function makeChunks(
  count: number,
  tier: EvidenceChunk['tier'] = 'A',
  startSourceIndex = 1,
): EvidenceChunk[] {
  return Array.from({ length: count }, (_, i) => ({
    sourceIndex: startSourceIndex + i,
    chunkIndex: 1,
    evidenceId: formatEvidenceId(startSourceIndex + i, 1),
    tier,
    tierReason: 'test',
    title: `title-${startSourceIndex + i}`,
    url: `https://example.com/${startSourceIndex + i}`,
    text: 'text',
    startOffset: 0,
    endOffset: 4,
  }));
}

function main() {
  testLongContentSplitsIntoTwoChunks();
  testShortContentOnlyProducesOneChunk();
  testChunkTruncatesAtMaxChars();
  testEmptyContentProducesNoChunks();
  testOffsetsMatchOriginalContentPositions();
  testEvidenceIdRoundTrip();
  testCapReturnsAllWhenUnderLimit();
  testCapPrioritizesHigherTier();
  console.log('\n全部通过 ✅');
}

main();
