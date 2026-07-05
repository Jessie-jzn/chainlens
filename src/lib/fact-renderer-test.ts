// 跑: node --import tsx src/lib/fact-renderer-test.ts

import assert from 'node:assert/strict';
import { createFactPlaceholderRenderer, renderFactPlaceholders, UNRESOLVED_FACT_MARK } from './fact-renderer';
import { buildFactIndex } from './financial-ledger';
import type { FinancialFactLedger } from './financial-ledger';

function makeLedger(): FinancialFactLedger {
  return {
    facts: [
      {
        category: 'quarterly_latest_earnings',
        period: 'FQ3-26',
        metric: 'revenue',
        label: 'Revenue / net sales',
        basis: 'Consolidated',
        value: '$41.456B',
        unit: 'USD',
        evidenceId: '36-04',
        tier: 'A',
        sourceTitle: 'FQ3 Press Release',
      },
      {
        category: 'quarterly_latest_earnings',
        period: 'FQ3-26',
        metric: 'gross_margin',
        label: 'GAAP gross margin',
        basis: 'GAAP',
        value: '84.6',
        unit: '%',
        evidenceId: '36-03',
        tier: 'A',
        sourceTitle: 'FQ3 Press Release',
      },
      {
        category: 'quarterly_latest_earnings',
        period: 'FQ3-26',
        metric: 'gaap_eps',
        label: 'GAAP EPS',
        basis: 'GAAP',
        value: '24.67',
        unit: 'USD/share',
        evidenceId: '36-04',
        tier: 'A',
        sourceTitle: 'FQ3 Press Release',
      },
    ],
    marketFacts: [],
    conflicts: [],
    warnings: [],
  };
}

function testFactIdAssignment() {
  const ledger = makeLedger();
  const { byId, idOf } = buildFactIndex(ledger);

  assert.ok(byId.has('revenue@FQ3-26@consolidated'));
  assert.ok(byId.has('gross_margin@FQ3-26@gaap'));
  assert.equal(idOf.get(ledger.facts[0]), 'revenue@FQ3-26@consolidated');

  // 同身份两条 fact（理论上冲突裁决后不该有，但 ID 分配必须不塌）
  const dupLedger: FinancialFactLedger = {
    ...ledger,
    facts: [ledger.facts[0], { ...ledger.facts[0] }],
  };
  const dup = buildFactIndex(dupLedger);
  assert.equal(dup.byId.size, 2);
  assert.ok(dup.byId.has('revenue@FQ3-26@consolidated~2'));

  console.log('[PASS] Fact ID 确定性分配与冲突后缀');
}

function testSimpleReplacement() {
  const { text, unresolvedIds } = renderFactPlaceholders(
    '最新财季营收 {{fact:revenue@FQ3-26@consolidated}}，GAAP 毛利率 {{fact:gross_margin@FQ3-26@gaap}}，EPS {{fact:gaap_eps@FQ3-26@gaap}}。',
    makeLedger(),
  );

  assert.equal(
    text,
    '最新财季营收 $41.456B[36-04·A级]，GAAP 毛利率 84.6%[36-03·A级]，EPS $24.67[36-04·A级]。',
  );
  assert.equal(unresolvedIds.length, 0);

  console.log('[PASS] 占位符替换为数值 + citation');
}

function testStreamingSplitPlaceholder() {
  const renderer = createFactPlaceholderRenderer(makeLedger());
  let out = '';
  // 占位符被切成三段流入
  out += renderer.transform('营收为 {{fa');
  out += renderer.transform('ct:revenue@FQ3');
  out += renderer.transform('-26@consolidated}}，环比强劲。');
  out += renderer.flush();

  assert.equal(out, '营收为 $41.456B[36-04·A级]，环比强劲。');

  console.log('[PASS] 跨 delta 切分的占位符正确缓冲替换');
}

function testUnknownIdMarked() {
  const renderer = createFactPlaceholderRenderer(makeLedger());
  const out = renderer.transform('净利润 {{fact:gaap_net_income@FQ9-99}} 创新高。') + renderer.flush();

  assert.ok(out.includes(`${UNRESOLVED_FACT_MARK}gaap_net_income@FQ9-99]`));
  assert.deepEqual(renderer.unresolvedIds(), ['gaap_net_income@FQ9-99']);

  console.log('[PASS] 未知 Fact ID 输出可见标记并记录');
}

function testDanglingPlaceholderFlushedRaw() {
  const renderer = createFactPlaceholderRenderer(makeLedger());
  const emitted = renderer.transform('结尾是残缺占位符 {{fact:reven');
  const tail = renderer.flush();

  assert.equal(emitted, '结尾是残缺占位符 ');
  assert.equal(tail, '{{fact:reven', '未闭合残段在 flush 时原样吐出');

  console.log('[PASS] 流结束时残缺占位符原样放行');
}

function testStrayBracesPassThrough() {
  const renderer = createFactPlaceholderRenderer(makeLedger());
  const long = '模板语法示例 {{name}} 以及孤立 {{ 后面跟很长的普通文本，' + 'x'.repeat(150) + ' 结束。';
  const out = renderer.transform(long) + renderer.flush();

  assert.equal(out, long, '非 fact 占位的花括号内容不能被吞');

  console.log('[PASS] 孤立花括号文本原样通过');
}

function main() {
  testFactIdAssignment();
  testSimpleReplacement();
  testStreamingSplitPlaceholder();
  testUnknownIdMarked();
  testDanglingPlaceholderFlushedRaw();
  testStrayBracesPassThrough();
  console.log('\n全部通过 ✅');
}

main();
