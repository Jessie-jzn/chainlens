// 跑: node --import tsx src/lib/financial-extractor-test.ts

import assert from 'node:assert/strict';
import { extractFactsWithLLM, buildFinancialFactLedgerWithLLM } from './financial-extractor';
import { buildFinancialFactLedger } from './financial-ledger';
import type { CompleteFn } from './financial-extractor';
import type { EvidenceChunk } from './evidence';

// 真实官方证据块都是数字密集的（触发 isNumberDenseChunk 才会送 LLM）。
// 合成短块补一段中性财务填充，让抽取路径正常触发；填充值不与任何断言冲突，
// 且注入的 fakeComplete 忽略输入，填充不会产出事实。
const DENSE_FILLER =
  ' Selected balance sheet items: total assets $67,890 million, inventories $8,765 million, long-term debt $9,012 million, total equity $45,678 million as of the period end.';

function makeChunk(text: string, title = 'Example Company Reports Third Quarter Fiscal 2026 Results'): EvidenceChunk {
  const full = `${text}${DENSE_FILLER}`;
  return {
    sourceIndex: 1,
    chunkIndex: 1,
    evidenceId: '1-01',
    tier: 'A',
    tierReason: 'Company IR',
    title,
    url: 'https://investors.example.com/results',
    text: full,
    startOffset: 0,
    endOffset: full.length,
  };
}

function fakeComplete(response: unknown): CompleteFn {
  return async () => JSON.stringify(response);
}

async function testExtractsAndConvertsVerifiedFacts() {
  const chunk = makeChunk('Revenue of $41.456 billion for the third quarter of fiscal 2026. GAAP gross margin was 84.6%.');
  const result = await extractFactsWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          evidence_id: '1-01',
          metric: 'revenue',
          period: 'FQ3-26',
          basis: 'Consolidated',
          value_text: '41.456',
          scale: 'billion',
          quote: 'Revenue of $41.456 billion for the third quarter of fiscal 2026.',
        },
        {
          evidence_id: '1-01',
          metric: 'gross_margin',
          period: 'FQ3-26',
          basis: 'GAAP',
          value_text: '84.6',
          scale: 'percent',
          quote: 'GAAP gross margin was 84.6%.',
        },
      ],
    }),
  );

  assert.equal(result.facts.length, 2);
  assert.equal(result.rejectedCount, 0);
  const revenue = result.facts.find((f) => f.metric === 'revenue');
  assert.equal(revenue?.value, '$41.456B');
  assert.equal(revenue?.unit, 'USD');
  assert.equal(revenue?.period, 'FQ3-26');
  assert.equal(revenue?.category, 'quarterly_latest_earnings');
  const margin = result.facts.find((f) => f.metric === 'gross_margin');
  assert.equal(margin?.value, '84.6');
  assert.equal(margin?.unit, '%');
  assert.ok(result.processedChunkIds.has('1-01'));

  console.log('[PASS] LLM 抽取 + 回验通过的事实正确转换');
}

async function testRejectsHallucinatedQuoteAndValue() {
  const chunk = makeChunk('Revenue of $41.456 billion for the third quarter of fiscal 2026.');
  const result = await extractFactsWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          // quote 不在原文 → 拒绝
          evidence_id: '1-01',
          metric: 'revenue',
          period: 'FQ3-26',
          value_text: '39.2',
          scale: 'billion',
          quote: 'Revenue of $39.2 billion for the third quarter.',
        },
        {
          // quote 在原文但数字不在 quote 里 → 拒绝
          evidence_id: '1-01',
          metric: 'revenue',
          period: 'FQ3-26',
          value_text: '28.243',
          scale: 'billion',
          quote: 'Revenue of $41.456 billion for the third quarter of fiscal 2026.',
        },
      ],
    }),
  );

  assert.equal(result.facts.length, 0);
  assert.equal(result.rejectedCount, 2, '幻觉 quote 和编造数字都必须被字面回验拒绝');

  console.log('[PASS] 幻觉 quote / 编造数字被字面回验拒绝');
}

async function testRejectsScaleConflict() {
  const chunk = makeChunk('GAAP net income of $1,885 million for the third quarter of fiscal 2026.');
  const result = await extractFactsWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          evidence_id: '1-01',
          metric: 'gaap_net_income',
          period: 'FQ3-26',
          basis: 'GAAP',
          value_text: '1,885',
          scale: 'billion', // 原文写 million，声称 billion → 拒绝
          quote: 'GAAP net income of $1,885 million for the third quarter of fiscal 2026.',
        },
      ],
    }),
  );

  assert.equal(result.facts.length, 0);
  assert.equal(result.rejectedCount, 1);

  console.log('[PASS] scale 与原文单位词矛盾时拒绝');
}

async function testRejectsMetricScaleMismatch() {
  const chunk = makeChunk('Gross profit was $35.056 billion and GAAP gross margin was 84.6% in the third quarter of fiscal 2026.');
  const result = await extractFactsWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          // 毛利润金额被抽成 gross_margin（scale billion）→ 拒绝
          evidence_id: '1-01',
          metric: 'gross_margin',
          period: 'FQ3-26',
          basis: 'GAAP',
          value_text: '35.056',
          scale: 'billion',
          quote: 'Gross profit was $35.056 billion and GAAP gross margin was 84.6% in the third quarter of fiscal 2026.',
        },
        {
          evidence_id: '1-01',
          metric: 'gross_margin',
          period: 'FQ3-26',
          basis: 'GAAP',
          value_text: '84.6',
          scale: 'percent',
          quote: 'Gross profit was $35.056 billion and GAAP gross margin was 84.6% in the third quarter of fiscal 2026.',
        },
      ],
    }),
  );

  assert.equal(result.facts.length, 1, '只有 percent 的毛利率能通过');
  assert.equal(result.facts[0].value, '84.6');
  assert.equal(result.rejectedCount, 1);

  console.log('[PASS] metric 与 scale 不匹配（毛利润金额冒充毛利率）被拒绝');
}

async function testRevenueBasisCoercedToConsolidated() {
  const chunk = makeChunk('Revenue of $41.456 billion for the third quarter of fiscal 2026.');
  const result = await extractFactsWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          evidence_id: '1-01',
          metric: 'revenue',
          period: 'FQ3-26',
          basis: 'GAAP', // 营收没有 GAAP 口径之分 → 归一为 Consolidated
          value_text: '41.456',
          scale: 'billion',
          quote: 'Revenue of $41.456 billion for the third quarter of fiscal 2026.',
        },
      ],
    }),
  );

  assert.equal(result.facts.length, 1);
  assert.equal(result.facts[0].basis, 'Consolidated');

  console.log('[PASS] 营收口径统一归 Consolidated');
}

async function testTableFormattedQuoteMatchesRelaxed() {
  const chunk = makeChunk(
    'Gross margin 35,056 17,755 _Percent of revenue_ _84.6_ _%_ _74.4_ _%_ for the third quarter of fiscal 2026.',
  );
  const result = await extractFactsWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          evidence_id: '1-01',
          metric: 'gross_margin',
          period: 'FQ3-26',
          basis: 'GAAP',
          value_text: '84.6',
          scale: 'percent',
          // LLM 引用时去掉了下划线格式符 → 宽松归一后仍应匹配
          quote: 'Percent of revenue 84.6 %',
        },
      ],
    }),
  );

  assert.equal(result.facts.length, 1, '表格格式符不应导致字面回验失败');
  assert.equal(result.facts[0].value, '84.6');

  console.log('[PASS] 表格格式符（下划线等）不影响 quote 回验');
}

async function testImplausiblePeriodYearFallsBack() {
  const chunk = makeChunk('Revenue of $9.30 billion for the second quarter of fiscal 2026.');
  const result = await extractFactsWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          evidence_id: '1-01',
          metric: 'revenue',
          period: 'FQ2-10', // 2010 财年不可信 → 回退局部推断
          value_text: '9.30',
          scale: 'billion',
          quote: 'Revenue of $9.30 billion for the second quarter of fiscal 2026.',
        },
      ],
    }),
  );

  assert.equal(result.facts.length, 1);
  assert.equal(result.facts[0].period, 'FQ2-26', '不可信年份应回退到句子级推断');

  console.log('[PASS] 不可信期间年份回退到局部推断');
}

async function testUnknownPeriodFallsBackToLocalInference() {
  const chunk = makeChunk('Revenue of $9.30 billion for the second quarter of fiscal 2026.');
  const result = await extractFactsWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          evidence_id: '1-01',
          metric: 'revenue',
          period: 'unknown',
          value_text: '9.30',
          scale: 'billion',
          quote: 'Revenue of $9.30 billion for the second quarter of fiscal 2026.',
        },
      ],
    }),
  );

  assert.equal(result.facts.length, 1);
  assert.equal(result.facts[0].period, 'FQ2-26', 'period unknown 时应从 quote 位置的局部窗口推断');

  console.log('[PASS] period unknown 回退到句子级期间推断');
}

async function testBatchFailureFallsBackToRegex() {
  const chunk = makeChunk(
    'Revenue of $41.456 billion. GAAP gross margin was 84.6%. Operating cash flow of $25.388 billion.',
  );
  const failingComplete: CompleteFn = async () => {
    throw new Error('LLM unavailable');
  };

  const withLLM = await buildFinancialFactLedgerWithLLM([chunk], new Map(), failingComplete);
  const regexOnly = buildFinancialFactLedger([chunk]);

  assert.ok(withLLM.facts.length > 0, 'LLM 失败时应有正则回退结果');
  assert.equal(withLLM.facts.length, regexOnly.facts.length, '回退结果应与纯正则一致');
  assert.ok(withLLM.warnings.some((w) => w.includes('fell back to regex')));

  console.log('[PASS] LLM 批次失败时回退正则抽取');
}

async function testFullPipelineAssemblesLLMFacts() {
  const chunk = makeChunk('Revenue of $41.456 billion for the third quarter of fiscal 2026.');
  const ledger = await buildFinancialFactLedgerWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          evidence_id: '1-01',
          metric: 'revenue',
          period: 'FQ3-26',
          basis: 'Consolidated',
          value_text: '41.456',
          scale: 'billion',
          quote: 'Revenue of $41.456 billion for the third quarter of fiscal 2026.',
        },
      ],
    }),
  );

  const revenue = ledger.facts.find((f) => f.metric === 'revenue');
  assert.ok(revenue, 'LLM 事实应进入最终 ledger');
  assert.ok(revenue?.amount !== undefined && Math.abs(revenue.amount - 41456) < 1, '装配管线应计算归一 amount');
  assert.equal(ledger.conflicts.length, 0);

  console.log('[PASS] LLM 事实走完整装配管线（去重/归一/冲突裁决）');
}

async function testRetryFillsMissingCoreMetrics() {
  const chunk = makeChunk(
    'Revenue of $41.456 billion for the third quarter of fiscal 2026. Gross margin Percent of revenue 84.6 % for the third quarter of fiscal 2026.',
  );
  let calls = 0;
  const complete: CompleteFn = async (messages) => {
    calls += 1;
    const isRetry = messages.some((m) => m.content.includes('本次为补抽'));
    if (!isRetry) {
      // 第一遍只抽到营收，漏掉毛利率
      return JSON.stringify({
        facts: [
          {
            evidence_id: '1-01',
            metric: 'revenue',
            period: 'FQ3-26',
            value_text: '41.456',
            scale: 'billion',
            quote: 'Revenue of $41.456 billion for the third quarter of fiscal 2026.',
          },
        ],
      });
    }
    return JSON.stringify({
      facts: [
        {
          evidence_id: '1-01',
          metric: 'gross_margin',
          period: 'FQ3-26',
          basis: 'GAAP',
          value_text: '84.6',
          scale: 'percent',
          quote: 'Percent of revenue 84.6 %',
        },
      ],
    });
  };

  const ledger = await buildFinancialFactLedgerWithLLM([chunk], new Map(), complete);

  assert.ok(calls >= 2, '应触发补抽调用');
  assert.ok(
    ledger.facts.some((f) => f.metric === 'gross_margin' && f.period === 'FQ3-26' && f.value === '84.6'),
    '补抽应把漏掉的最新财季毛利率补进 ledger',
  );

  console.log('[PASS] 最新财季核心指标缺口触发定向补抽');
}

async function testRejectsCrossBatchEvidenceId() {
  const chunk = makeChunk('Revenue of $41.456 billion for the third quarter of fiscal 2026.');
  const result = await extractFactsWithLLM(
    [chunk],
    new Map(),
    fakeComplete({
      facts: [
        {
          evidence_id: '99-01', // 不在本批次 → 拒绝
          metric: 'revenue',
          period: 'FQ3-26',
          value_text: '41.456',
          scale: 'billion',
          quote: 'Revenue of $41.456 billion for the third quarter of fiscal 2026.',
        },
      ],
    }),
  );

  assert.equal(result.facts.length, 0);
  assert.equal(result.rejectedCount, 1);

  console.log('[PASS] 串号 evidence_id 被拒绝');
}

async function testSparseChunkSkipsLLMFallsBackToRegex() {
  // 纯叙述块（数字稀疏）不应送 LLM，改走免费正则回退，节省 token
  const sparse: EvidenceChunk = {
    sourceIndex: 5,
    chunkIndex: 1,
    evidenceId: '5-01',
    tier: 'A',
    tierReason: 'Company IR',
    title: 'Management commentary on AI demand',
    url: 'https://investors.example.com/mdna',
    text: 'AI is driving unprecedented demand for memory and storage, and the company expects this secular trend to continue as data center customers expand capacity. Management remains confident in the long-term outlook.',
    startOffset: 0,
    endOffset: 0,
  };

  let llmCalled = false;
  const complete: CompleteFn = async () => {
    llmCalled = true;
    return JSON.stringify({ facts: [] });
  };

  const result = await extractFactsWithLLM([sparse], new Map(), complete);
  assert.equal(llmCalled, false, '稀疏叙述块不应触发 LLM 调用');
  assert.equal(result.processedChunkIds.has('5-01'), false, '未送 LLM 的块不算已处理，交给正则回退');

  console.log('[PASS] 稀疏叙述块跳过 LLM，省 token');
}

async function main() {
  await testExtractsAndConvertsVerifiedFacts();
  await testRejectsHallucinatedQuoteAndValue();
  await testRejectsScaleConflict();
  await testRejectsMetricScaleMismatch();
  await testRevenueBasisCoercedToConsolidated();
  await testTableFormattedQuoteMatchesRelaxed();
  await testImplausiblePeriodYearFallsBack();
  await testUnknownPeriodFallsBackToLocalInference();
  await testBatchFailureFallsBackToRegex();
  await testFullPipelineAssemblesLLMFacts();
  await testRetryFillsMissingCoreMetrics();
  await testRejectsCrossBatchEvidenceId();
  await testSparseChunkSkipsLLMFallsBackToRegex();
  console.log('\n全部通过 ✅');
}

main();
