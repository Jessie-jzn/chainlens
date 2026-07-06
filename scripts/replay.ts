// 离线回放已保存的研究运行，零 API 调用。
// 用途：改动 ledger 抽取 / 冲突裁决 / financial-sanity / 占位符渲染等纯逻辑后，
// 拿一次真实运行的证据存档重跑，立刻看新逻辑的输出，不用再花 token 跑全流程。
//
// 抓取存档（跑一次真实研究，把 SSE 存下来）：
//   curl -N -s -X POST localhost:3000/api/chat \
//     -H 'Content-Type: application/json' \
//     -d '{"question":"分析 Micron 最新一季度业绩","skillId":"company-research","autoVerify":true}' \
//     > fixtures/micron.sse
//
// 回放：
//   node --import tsx scripts/replay.ts fixtures/micron.sse          # 正则重建 ledger（默认，免费）
//   node --import tsx scripts/replay.ts fixtures/micron.sse --llm    # LLM 重建（调 grader，花少量 token）

import { readFileSync } from 'node:fs';
import { buildFinancialFactLedger } from '../src/lib/financial-ledger';
import { buildFinancialFactLedgerWithLLM } from '../src/lib/financial-extractor';
import { checkFinancialSanity } from '../src/lib/financial-sanity';
import type { EvidenceChunk } from '../src/lib/evidence';
import type { DateInfo } from '../src/lib/date-infer';

type SourcesEvent = {
  type: 'sources';
  evidenceChunks: EvidenceChunk[];
  sourcesText: string;
  sources: Array<{ globalIndex: number; dateInfo?: DateInfo }>;
};

function parseSse(path: string): any[] {
  const raw = readFileSync(path, 'utf8');
  const events: any[] = [];
  for (const line of raw.split('\n')) {
    const m = /^data:\s*(\{.*\})\s*$/.exec(line);
    if (!m) continue;
    try {
      events.push(JSON.parse(m[1]));
    } catch {
      // 超时截断的最后一行可能是残缺 JSON，跳过
    }
  }
  return events;
}

async function main() {
  const path = process.argv[2];
  const useLlm = process.argv.includes('--llm');
  if (!path) {
    console.error('用法: node --import tsx scripts/replay.ts <run.sse> [--llm]');
    process.exit(1);
  }

  const events = parseSse(path);
  const sources = events.find((e): e is SourcesEvent => e.type === 'sources');
  if (!sources) {
    console.error('未找到 sources 事件；该存档可能在搜索阶段就中断了。');
    process.exit(1);
  }

  const chunks = sources.evidenceChunks ?? [];
  const report = events
    .filter((e) => e.type === 'delta')
    .map((e) => e.text)
    .join('');
  const sourceDates = new Map<number, DateInfo>(
    (sources.sources ?? [])
      .filter((s) => s.dateInfo)
      .map((s) => [s.globalIndex, s.dateInfo as DateInfo]),
  );

  console.log(`存档: ${path}`);
  console.log(`证据块: ${chunks.length} | 报告: ${report.length} 字符 | ledger 重建: ${useLlm ? 'LLM' : '正则'}`);

  const startedAt = Date.now();
  const ledger = useLlm
    ? await buildFinancialFactLedgerWithLLM(chunks, sourceDates)
    : buildFinancialFactLedger(chunks, sourceDates);
  console.log(`ledger 重建耗时: ${Date.now() - startedAt}ms`);

  console.log(`\n=== Ledger ===`);
  console.log(`facts: ${ledger.facts.length} | conflicts: ${ledger.conflicts.length}`);
  const latest = ledger.facts.filter((f) => f.category === 'quarterly_latest_earnings');
  if (latest.length > 0) {
    console.log('最新财季事实:');
    for (const f of latest.slice(0, 12)) {
      console.log(`  ${f.metric}${f.basis ? `(${f.basis})` : ''}${f.segment ? ` [${f.segment}]` : ''} = ${f.value} ${f.unit}  [${f.evidenceId}]`);
    }
  }
  if (ledger.conflicts.length > 0) {
    console.log('冲突（已从 ledger 移除）:');
    for (const c of ledger.conflicts) {
      console.log(`  ${c.period} ${c.label}: ${c.candidates.map((x) => x.value).join(' vs ')}`);
    }
  }
  const notableWarnings = ledger.warnings.filter((w) => /Extraction|Plausibility/.test(w));
  for (const w of notableWarnings) console.log(`  ⚠️ ${w}`);

  console.log(`\n=== 报告残留检查 ===`);
  const leftovers = report.match(/\{\{fact:[^}\n]{1,80}\}\}/g) ?? [];
  const unknownMarks = report.match(/⚠️\[未收录事实:[^\]\n]{1,80}\]/g) ?? [];
  console.log(`未渲染占位符: ${leftovers.length}${leftovers.length ? ' ' + leftovers.slice(0, 3).join(', ') : ''}`);
  console.log(`未收录事实标记: ${unknownMarks.length}${unknownMarks.length ? ' ' + unknownMarks.slice(0, 3).join(', ') : ''}`);

  console.log(`\n=== financial-sanity（当前规则重跑）===`);
  const sanity = checkFinancialSanity(report, ledger);
  console.log(`issues: ${sanity.issuesFound} | ${sanity.summary}`);
  for (const i of sanity.issues) {
    console.log(`  [${i.severity}] ${i.evidence} :: ${String(i.reason).slice(0, 120)}`);
  }
}

main();
