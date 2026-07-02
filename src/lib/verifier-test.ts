// 临时脚本：验证 verifier 灵敏度（轻量 + 深度路径）。
// 跑: pnpm exec tsx src/lib/verifier-test.ts

import {
  checkCitationIntegrity,
  deepVerifyReport,
  type VerifySource,
} from './verifier';
import type { EvidenceChunk } from './evidence';

const fakeSources: VerifySource[] = [
  {
    globalIndex: 1,
    tier: 'B',
    tierReason: '财新',
    title: 'HBM 上游材料分析',
    url: 'https://example.com/1',
    content:
      'HBM 上游主要包括前驱体、电镀液、环氧塑封料三大类。雅克科技是 SK 海力士的前驱体供应商。',
  },
  {
    globalIndex: 2,
    tier: 'B',
    tierReason: '路透',
    title: 'TSV 工艺成本拆解',
    url: 'https://example.com/2',
    content: 'TSV 相关工艺在 HBM 制造中成本占比约 30%。',
  },
];

const fakeReport = `## 一、概述
HBM 是一种 3D 堆叠 DRAM 技术 [1·B]。

## 二、上游
雅克科技是 SK 海力士的前驱体供应商 [1·B]。
SK 海力士占 HBM 市场 60% 份额 [1·B]。
三星电子目前市值约 5000 亿美元 [2·B]。

## 三、产业链卡点
TSV 工艺成本占比约 30% [2·B]。
联瑞新材的净利率高达 45% [1·B]。
`;

const fakeEvidenceChunks: EvidenceChunk[] = [
  {
    sourceIndex: 1,
    chunkIndex: 1,
    evidenceId: '1-01',
    tier: 'B',
    tierReason: '财新',
    title: 'HBM 上游材料分析',
    url: 'https://example.com/1',
    text: 'HBM 上游主要包括前驱体、电镀液、环氧塑封料三大类。',
    startOffset: 0,
    endOffset: 28,
  },
  {
    sourceIndex: 2,
    chunkIndex: 1,
    evidenceId: '2-01',
    tier: 'B',
    tierReason: '路透',
    title: 'TSV 工艺成本拆解',
    url: 'https://example.com/2',
    text: 'TSV 相关工艺在 HBM 制造中成本占比约 30%。',
    startOffset: 0,
    endOffset: 30,
  },
];

function hasAnyLLMKey() {
  return Boolean(
    process.env.DEEPSEEK_API_KEY ||
      process.env.OPENAI_API_KEY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.TONGYI_API_KEY,
  );
}

async function main() {
  console.log('=== citation 完整性 ===');
  const integrity = checkCitationIntegrity(fakeReport, fakeSources);
  console.log(integrity.summary, 'issues:', integrity.issuesFound);

  console.log('\n=== chunk citation 完整性 ===');
  const chunkIntegrity = checkCitationIntegrity(
    'HBM 上游包括前驱体。[1-01·B]\n这条引用了不存在的块。[1-99·B]\n这条把 B 级误写成 A 级。[2-01·A]',
    fakeSources,
    fakeEvidenceChunks,
  );
  console.log(chunkIntegrity.summary, 'issues:', chunkIntegrity.issuesFound);
  if (chunkIntegrity.issuesFound !== 2) {
    throw new Error(`chunk 完整性预期发现 2 个问题，实际 ${chunkIntegrity.issuesFound}`);
  }

  if (!hasAnyLLMKey()) {
    console.log('\n跳过深度核查：未配置 LLM API Key');
    return;
  }

  console.log('\n=== 深度核查（需 API Key）===');
  const deep = await deepVerifyReport(fakeReport, fakeSources, fakeEvidenceChunks);
  console.log(`totalChecked: ${deep.totalChecked}, issues: ${deep.issuesFound}`);
  deep.issues.forEach((issue, i) => {
    console.log(`\n[${i + 1}] ${issue.severity}: ${issue.claim.slice(0, 40)}...`);
    console.log(`  reason: ${issue.reason}`);
  });
}

main().catch((e) => {
  console.error('Error:', e);
  process.exit(1);
});
