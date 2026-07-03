// 临时脚本：验证 curateOfficialContent 关键词定位窗口逻辑。
// 跑: pnpm exec tsx src/lib/official-content-test.ts

import assert from 'node:assert/strict';
import {
  curateOfficialContent,
  curateOfficialContentWindows,
  formatCuratedWindowsText,
  isLikelyAdWindow,
  scoreFinancialWindow,
  EARNINGS_CURATE_OPTIONS,
  extractEarningsMetricWindows,
  isLikelyBalanceSheetWindow,
} from './official-content';
import { splitEvidenceChunks, splitEvidenceChunksFromSegments } from './evidence';

// 用例 1：命中关键词时，应保留开头 + 关键词附近窗口，而不是只切文档开头
function testKeepsIntroAndKeywordWindows() {
  const filler = '这里是与本次子问题无关的填充段落。'.repeat(60); // 确保目标数据出现在默认 introChars(800) 之后
  const target = '公司披露：Micron 存储业务分部收入占比为 45%，计算与逻辑存储器占比为 30%。';
  const rawContent = `Micron Technology 公司简介开头段落。${filler}${target}`;

  const curated = curateOfficialContent(rawContent, ['分部'], '摘要占位内容');

  assert.ok(curated.includes('公司简介开头段落'), '应保留文档开头背景');
  assert.ok(curated.includes('存储业务分部收入占比'), '应命中关键词附近的真实数据段落');

  console.log('[PASS] 命中关键词时保留开头 + 关键词窗口');
}

// 用例 2：完全没命中关键词时，退化为"开头 + 摘要"，不应报错或返回空
function testFallsBackWhenNoKeywordMatch() {
  const rawContent = '一段完全不含目标关键词的官方文档全文，重复填充内容。'.repeat(10);
  const fallback = '这是原本的摘要内容';

  const curated = curateOfficialContent(rawContent, ['不存在的关键词XYZ'], fallback);

  assert.ok(curated.includes(fallback), '未命中关键词时应保留原摘要兜底');

  console.log('[PASS] 未命中关键词时正确退化为开头+摘要');
}

// 用例 3：空 rawContent 直接返回 fallbackContent
function testEmptyRawContentReturnsFallback() {
  const curated = curateOfficialContent('   ', ['revenue'], '摘要内容');
  assert.equal(curated, '摘要内容');

  console.log('[PASS] 空 rawContent 直接返回摘要');
}

// 用例 4：多个关键词命中位置相邻/重叠时应合并，不重复输出同一段文本
function testMergesOverlappingWindows() {
  const target = 'segment revenue 数据在这里，customer concentration 数据紧跟其后。';
  // 确保目标出现在默认 introChars(800) 之后，否则会被"开头保留区"提前吞掉，走不到窗口提取逻辑
  const rawContent = `开头背景。${'填充。'.repeat(500)}${target}${'填充。'.repeat(50)}`;

  const curated = curateOfficialContent(rawContent, ['segment revenue', 'customer concentration'], '摘要', {
    windowRadius: 200,
  });

  const occurrences = curated.split('segment revenue').length - 1;
  assert.equal(occurrences, 1, '重叠窗口应合并成一段，不应重复出现');

  console.log('[PASS] 重叠关键词窗口正确合并去重');
}

// 用例 5：拼接结果超过 maxTotalChars 时应截断并加省略号
function testTruncatesToMaxTotalChars() {
  const target = 'gross margin 毛利率相关内容。';
  const rawContent = `开头。${'填充内容。'.repeat(200)}${target}`;

  const curated = curateOfficialContent(rawContent, ['gross margin'], '摘要', {
    maxTotalChars: 100,
  });

  assert.ok(curated.length <= 101, '结果长度应被截断到 maxTotalChars 附近');
  assert.ok(curated.endsWith('…'), '截断后应以省略号结尾');

  console.log('[PASS] 超长拼接结果正确截断');
}

// 用例 6：结构化窗口应独立返回，不再拼成一份连续文本
function testWindowsReturnedSeparately() {
  const filler = '无关填充。'.repeat(400);
  const windowA = '5月11日收盘价795美元，创历史新高。';
  const windowB = '5月26日盘中触及886美元，机构上调目标价。';
  const rawContent = `公司简介。${filler}${windowA}${'中间很远的内容。'.repeat(100)}${windowB}`;

  const windows = curateOfficialContentWindows(rawContent, ['美元', '目标价'], '摘要', {
    windowRadius: 80,
  });

  assert.ok(windows.length >= 3, `应包含 intro + 至少两个关键词窗口，实际 ${windows.length}`);
  assert.equal(windows[0].isIntro, true);
  assert.ok(windows.some((w) => w.text.includes('795美元')), '应保留第一个价格窗口');
  assert.ok(windows.some((w) => w.text.includes('886美元')), '应保留第二个价格窗口');

  // 展示文本仍可拼接，但切块应走分段逻辑
  const display = formatCuratedWindowsText(windows);
  assert.ok(display.includes('…'), '展示文本用省略号分隔各窗口');

  console.log('[PASS] 结构化窗口独立返回，展示文本与切块路径分离');
}

// 用例 7：广告/导流窗口应被过滤，不进入证据链
function testFiltersAdWindows() {
  assert.ok(isLikelyAdWindow('moomoo 开户 unlock up to $1000 APY'), '应识别广告文案');

  const filler = '无关填充。'.repeat(400);
  const adWindow = '立即注册 moomoo，unlock up to $1000，扫码下载领佣金。';
  const realWindow = '5月11日收盘价795美元，创历史新高。';
  const rawContent = `公司简介。${filler}${adWindow}${'中间内容。'.repeat(120)}${realWindow}`;

  const windows = curateOfficialContentWindows(rawContent, ['795美元', 'moomoo'], '摘要', {
    windowRadius: 60,
  });
  const joined = windows.map((w) => w.text).join(' ');

  assert.ok(!joined.includes('moomoo'), '广告窗口应被过滤');
  assert.ok(joined.includes('795美元'), '真实价格窗口应保留');

  console.log('[PASS] 广告/导流窗口被正确过滤');
}

// 用例 8：按窗口分别切块时，不应把两个窗口的句子缝进同一 chunk（$818 类幻觉根因）
function testSegmentsDoNotCrossWindowBoundaries() {
  const windowA = '5月11日收盘价795美元。这是窗口A的第二句。';
  const windowB = '5月26日盘中触及886美元。这是窗口B的第二句。';
  const joined = [windowA, windowB].join('\n…\n');
  const segments = [windowA, windowB];

  const chunks = splitEvidenceChunksFromSegments(
    {
      sourceIndex: 1,
      tier: 'B',
      tierReason: '媒体',
      title: '股价新闻',
      url: 'https://example.com/news',
      content: joined,
    },
    segments,
    { maxChunksPerSource: 6, sentencesPerChunk: 4, maxChunkChars: 500 },
  );

  assert.ok(chunks.length >= 2, '两个窗口应产出至少两个 chunk');
  const mixed = chunks.some(
    (c) => c.text.includes('795美元') && c.text.includes('886美元'),
  );
  assert.ok(!mixed, '分段切块不应把两个窗口的数字缝进同一 chunk');

  // 对照组：拼成 curateOfficialContent 同款文本再切，省略号分隔符挡不住每 4 句打包
  const naiveChunks = splitEvidenceChunks(
    {
      sourceIndex: 1,
      tier: 'B',
      tierReason: '媒体',
      title: '股价新闻',
      url: 'https://example.com/news',
      content: joined,
    },
    { maxChunksPerSource: 6, sentencesPerChunk: 4, maxChunkChars: 500 },
  );
  const naiveMixed = naiveChunks.some(
    (c) => c.text.includes('795美元') && c.text.includes('886美元'),
  );
  assert.ok(naiveMixed, '对照组：拼接文本切块会把两窗口句子缝进同一 chunk');

  console.log('[PASS] 按窗口分别切块，避免跨窗口句子缝合');
}

// 用例 9：业绩新闻稿应优先保留 Business Outlook / GAAP 等高价值窗口
function testPrioritizesFinancialWindowsForEarnings() {
  const filler = '无关填充段落。'.repeat(200);
  const lowValue = `${filler}third quarter commentary without numbers.`;
  const outlook = `${filler}Business Outlook for the fourth quarter: net sales of $49.0 billion to $51.0 billion, non-GAAP EPS of $30.00 to $32.00, and a non-GAAP gross margin of approximately 86%.`;
  const gaapBlock = `${filler}GAAP net income was $28.24 billion, or $24.67 per share. Non-GAAP net income was $28.86 billion, or $25.11 per share.`;
  const rawContent = `Micron Technology Reports Third Quarter Fiscal 2026 Results. Net sales were $41.46 billion.${lowValue}${gaapBlock}${outlook}`;

  const defaultWindows = curateOfficialContentWindows(
    rawContent,
    ['third quarter', 'Business Outlook', 'GAAP net income'],
    '摘要',
    { introChars: 800, maxWindows: 2, windowRadius: 200 },
    false,
  );
  const earningsWindows = curateOfficialContentWindows(
    rawContent,
    ['third quarter', 'Business Outlook', 'GAAP net income'],
    '摘要',
    { ...EARNINGS_CURATE_OPTIONS, maxWindows: 2, introChars: 800 },
    true,
  );

  const defaultJoined = defaultWindows.map((w) => w.text).join(' ');
  const earningsJoined = earningsWindows.map((w) => w.text).join(' ');

  assert.ok(
    scoreFinancialWindow(outlook) > scoreFinancialWindow(lowValue),
    'Business Outlook 窗口应比无数字评论得分更高',
  );
  assert.ok(
    earningsJoined.includes('Business Outlook') || earningsJoined.includes('GAAP net income'),
    '优先排序后应保留高价值财务窗口',
  );
  assert.ok(
    !defaultJoined.includes('Business Outlook') || defaultJoined.includes('third quarter'),
    '对照组：未优先时可能只保留文档顺序靠前的低价值窗口',
  );

  console.log('[PASS] 业绩新闻稿优先保留 Business Outlook / GAAP 窗口');
}

function testExtractsEarningsMetricWindows() {
  const rawContent = `
Micron Technology Reports Third Quarter Fiscal 2026 Results
Fiscal Q3 2026 highlights
Revenue of $41.46 billion versus $23.86 billion for the prior quarter and $9.30 billion for the same period last year
GAAP net income of $28.24 billion, or $24.67 per diluted share
Non-GAAP net income of $28.86 billion, or $25.11 per diluted share
Operating cash flow of $25.39 billion versus $11.90 billion for the prior quarter
Business Outlook for the fourth quarter of fiscal 2026 is as follows: net sales of $49.0 billion to $51.0 billion, non-GAAP EPS of $30.00 to $32.00, and a non-GAAP gross margin of approximately 86%.
Non-GAAP gross margin of approximately 86%
Micron has entered into long-term supply agreements with 16 strategic customers totaling approximately $22 billion, including take-or-pay provisions, cash deposits, and price floors.
Quarterly Business Unit Financial Results: CMBU revenue $13.769 billion, CDBU $11.524 billion, MCBU $11.521 billion, AEBU $4.634 billion.
Business Outlook for the fourth quarter of fiscal 2026: net sales of $50 billion plus or minus $10 billion, non-GAAP EPS of $31 plus or minus $1, and a non-GAAP gross margin of approximately 86%.
`;

  const windows = extractEarningsMetricWindows(rawContent);
  const joined = windows.join('\n');

  assert.ok(windows.length >= 4, '应抽取多个财务硬块');
  assert.ok(/41\.46/.test(joined), '应含 net sales');
  assert.ok(/25\.11/.test(joined), '应含 Non-GAAP EPS');
  assert.ok(/\$31 plus or minus \$1|31.*plus or minus/i.test(joined), '应含 ± 格式 EPS 指引');
  assert.ok(/CMBU.*13\.769/i.test(joined), '应含四分部收入');
  assert.ok(/16 strategic customer/i.test(joined), '应含 SCA 条款');

  const curated = curateOfficialContentWindows(
    rawContent,
    ['third quarter'],
    '摘要',
    EARNINGS_CURATE_OPTIONS,
    true,
  );
  const curatedText = curated.map((w) => w.text).join('\n');
  assert.ok(/41\.46/.test(curatedText), '整理后 evidence 应含 net sales');

  console.log('[PASS] regex 硬抽取业绩财务块');
}

function testFiltersBalanceSheetWindows() {
  const rawContent = `
Retained earnings $15.2 billion. Common stock $1.1 billion. Additional paid-in capital $12.0 billion.
Fiscal Q3 2026 highlights Revenue of $41.456 billion. GAAP net income of $28.243 billion, or $24.67 per diluted share.
Business Outlook net sales of $50 billion plus or minus $10 billion, non-GAAP EPS of $31 plus or minus $1.
`;

  assert.ok(isLikelyBalanceSheetWindow('Retained earnings $15.2 billion. Common stock $1.1 billion.'));
  const windows = curateOfficialContentWindows(
    rawContent,
    ['retained earnings', 'Revenue of', 'Business Outlook'],
    '摘要',
    EARNINGS_CURATE_OPTIONS,
    true,
  );
  const joined = windows.map((w) => w.text).join('\n');
  assert.ok(/41\.456/.test(joined), '应保留 Revenue 块');
  assert.ok(!/Retained earnings \$15\.2 billion\. Common stock/i.test(joined), '应过滤纯 BS 窗口');

  console.log('[PASS] 过滤资产负债表窗口');
}

function main() {
  testKeepsIntroAndKeywordWindows();
  testFallsBackWhenNoKeywordMatch();
  testEmptyRawContentReturnsFallback();
  testMergesOverlappingWindows();
  testTruncatesToMaxTotalChars();
  testWindowsReturnedSeparately();
  testFiltersAdWindows();
  testSegmentsDoNotCrossWindowBoundaries();
  testPrioritizesFinancialWindowsForEarnings();
  testExtractsEarningsMetricWindows();
  testFiltersBalanceSheetWindows();
  console.log('\n全部通过 ✅');
}

main();
