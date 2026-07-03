// 临时脚本：验证决策框架板块的建议性表述拦截规则。
// 跑: pnpm exec tsx src/lib/decision-framework-test.ts

import assert from 'node:assert/strict';
import { containsAdviceLeakage } from './decision-framework';

function testBlocksExplicitAdvice() {
  assert.ok(containsAdviceLeakage('建议买入，等待回调再加仓'));
  assert.ok(containsAdviceLeakage('建议逢低布局'));
  assert.ok(containsAdviceLeakage('现在不是卖出的好时机'));
  console.log('[PASS] 拦截明确/暗示性买卖建议');
}

function testBlocksTargetPriceAndValuationJudgement() {
  assert.ok(containsAdviceLeakage('卖方目标价 1000 美元'));
  assert.ok(containsAdviceLeakage('当前已被严重高估'));
  assert.ok(containsAdviceLeakage('估值已低估'));
  console.log('[PASS] 拦截目标价与高估/低估结论');
}

function testAllowsNeutralOpenQuestions() {
  const neutral = `
### 决策参考框架

**如果你已持有该股票**
- 这次 FY2026 Q3 财报的营收增长，多大程度上已经被过去两个月的股价涨幅提前计价？[6-01·B]

**不管是否持有都该关注**
- 报告八提到的客户集中度风险，你是否愿意在信息不全的情况下承担这部分不确定性？[8-01·C]

以上问题仅用于帮助你梳理决策所需的信息，不构成投资建议。
`.trim();

  assert.equal(containsAdviceLeakage(neutral), false);
  console.log('[PASS] 中性开放问题不误拦');
}

function main() {
  testBlocksExplicitAdvice();
  testBlocksTargetPriceAndValuationJudgement();
  testAllowsNeutralOpenQuestions();
  console.log('\n全部通过 ✅');
}

main();
