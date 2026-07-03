// 临时脚本：验证 planner.ts 里"官方优先"合并去重逻辑（不涉及网络请求的纯函数部分）。
// 跑: pnpm exec tsx src/lib/planner-test.ts

import assert from 'node:assert/strict';
import { filterFreshResultsForTimeRange, mergeOfficialFirst, dedupeSourcesByUrl, filterToLatestFiscalQuarter, fiscalQuarterScoreForSource, rankEarningsSources, detectLatestFiscalQuarterLabel } from './planner';
import type { SearchResult } from './search';
import type { GradedSource } from './grader';
import type { SubQuestion } from './skills/types';

function makeResult(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    title: 'title',
    url: 'https://example.com/a',
    content: 'content',
    score: 1,
    ...overrides,
  };
}

// 用例 1：官方结果排在前面，且不重复的常规结果也应保留
function testOfficialFirstAndKeepsUnique() {
  const official = [makeResult({ url: 'https://sec.gov/a', content: '官方全文摘要' })];
  const general = [
    makeResult({ url: 'https://sina.com.cn/b', content: '媒体报道 1' }),
    makeResult({ url: 'https://sina.com.cn/c', content: '媒体报道 2' }),
  ];

  const merged = mergeOfficialFirst(official, general);

  assert.equal(merged.length, 3, '官方 + 常规都应保留（无重复）');
  assert.equal(merged[0].url, 'https://sec.gov/a', '官方结果应排在最前面');

  console.log('[PASS] 官方结果优先排列，且不重复的常规结果都保留');
}

// 用例 2：URL 重复时应保留官方版本（更完整的内容），丢弃常规版本
function testDedupesKeepsOfficialVersion() {
  const official = [makeResult({ url: 'https://sec.gov/a', content: '官方全文，含分部营收细节' })];
  const general = [makeResult({ url: 'https://sec.gov/a', content: '同一 URL 的简短摘要版本' })];

  const merged = mergeOfficialFirst(official, general);

  assert.equal(merged.length, 1, 'URL 重复应去重为 1 条');
  assert.equal(merged[0].content, '官方全文，含分部营收细节', '重复时应保留官方版本的内容');

  console.log('[PASS] URL 重复时保留官方版本，丢弃常规重复项');
}

// 用例 3：合并后总数应被裁剪到上限（MERGED_MAX_SOURCES = 10），避免单个子问题的
// 分级/切块成本随官方检索的引入而线性失控
function testCapsTotalMergedSources() {
  const official = Array.from({ length: 5 }, (_, i) => makeResult({ url: `https://sec.gov/${i}` }));
  const general = Array.from({ length: 8 }, (_, i) => makeResult({ url: `https://sina.com.cn/${i}` }));

  const merged = mergeOfficialFirst(official, general);

  assert.equal(merged.length, 10, '合并结果应裁剪到 MERGED_MAX_SOURCES 上限');
  const officialCount = merged.filter((r) => r.url.startsWith('https://sec.gov/')).length;
  const generalCount = merged.filter((r) => r.url.startsWith('https://sina.com.cn/')).length;
  assert.equal(officialCount, 5, '5 条官方结果应全部保留（官方优先排在前面）');
  assert.equal(generalCount, 5, '剩余 5 个名额应由常规结果补足');

  console.log('[PASS] 合并结果正确裁剪到总量上限');
}

// 用例 4：12 个月窗口下，明确带 2020 日期的旧 10-K 不应进入后续证据链
function testFiltersStaleDatedSources() {
  const now = new Date('2026-07-03T00:00:00Z');
  const sources = [
    makeResult({
      title: 'Micron 2020 Form 10-K',
      url: 'https://www.sec.gov/Archives/edgar/data/723125/000072312520000066/mu-20200903.htm',
      content: 'Annual report for fiscal 2020.',
    }),
    makeResult({
      title: 'Micron Technology Reports Third Quarter Fiscal 2026 Results',
      url: 'https://investors.micron.com/news-releases/news-release-details/micron-technology-inc-reports-record-results-third-quarter',
      content: 'June 24, 2026 quarterly results.',
      publishedDate: '2026-06-24',
    }),
  ];

  const fresh = filterFreshResultsForTimeRange(sources, 'year', now);

  assert.equal(fresh.length, 1, '一年窗口应过滤掉明确过期的 2020 source');
  assert.equal(fresh[0].publishedDate, '2026-06-24', '最近 12 个月资料应保留');

  console.log('[PASS] 一年窗口会过滤明确过期的旧资料');
}

// 用例 5：无日期的公司 IR 页面先保留，避免误杀仍然有效的官方入口页
function testKeepsUndatedSources() {
  const now = new Date('2026-07-03T00:00:00Z');
  const source = makeResult({
    title: 'Micron Investor Relations',
    url: 'https://investors.micron.com/',
    content: 'Investor relations home page.',
  });

  const fresh = filterFreshResultsForTimeRange([source], 'year', now);

  assert.equal(fresh.length, 1, '完全无日期信号的资料应保留给后续分级/证据判断');

  console.log('[PASS] 无日期资料不会被本地时效过滤误杀');
}

// 用例 6：中文日期也应参与 12 个月过滤
function testParsesChineseDates() {
  const now = new Date('2026-07-03T00:00:00Z');
  const sources = [
    makeResult({
      title: '美光科技2020年10月客户集中度资料',
      url: 'https://example.com/old',
      content: '过时资料。',
    }),
    makeResult({
      title: '美光科技2026年6月业绩新闻稿',
      url: 'https://example.com/recent',
      content: '2026年6月24日发布。',
    }),
  ];

  const fresh = filterFreshResultsForTimeRange(sources, 'year', now);

  assert.equal(fresh.length, 1, '中文旧日期也应被过滤');
  assert.equal(fresh[0].url, 'https://example.com/recent', '中文近期日期应保留');

  console.log('[PASS] 中文日期可用于本地时效过滤');
}

// 用例 7：最新财报常见英文发布日期也应参与 3 个月窗口过滤，避免旧季度报告混入
function testParsesEnglishEarningsDates() {
  const now = new Date('2026-07-03T00:00:00Z');
  const sources = [
    makeResult({
      title: 'Micron Technology Reports Second Quarter Fiscal 2026 Results',
      url: 'https://investors.micron.com/q2',
      content: 'The company announced results on March 20, 2026.',
    }),
    makeResult({
      title: 'Micron Technology Reports Third Quarter Fiscal 2026 Results',
      url: 'https://investors.micron.com/q3',
      content: 'The company announced results on June 24, 2026.',
    }),
  ];

  const fresh = filterFreshResultsForTimeRange(sources, '3months', now);

  assert.equal(fresh.length, 1, '3 个月窗口应过滤 3 月发布的旧季度财报');
  assert.equal(fresh[0].url, 'https://investors.micron.com/q3', '6 月发布的最新季度财报应保留');

  console.log('[PASS] 英文财报发布日期可用于 3 个月时效过滤');
}

// 用例 8：明显未来发布日期是异常来源，应过滤；但正文里的远期预测年份不能误杀
function testFiltersFutureDatedSourcesButKeepsForecasts() {
  const now = new Date('2026-07-03T00:00:00Z');
  const sources = [
    makeResult({
      title: '新浪财经 2027年5月11日 美光目标价上调',
      url: 'https://finance.example.com/future-dated',
      content: '信息日期异常标为未来时间。',
    }),
    makeResult({
      title: 'Aletheia Capital raises Micron target',
      url: 'https://finance.example.com/forecast',
      content: 'The report forecasts Micron EPS growth through 2027E, but the article has no publish date.',
    }),
  ];

  const fresh = filterFreshResultsForTimeRange(sources, 'year', now);

  assert.equal(fresh.length, 1, '明显未来发布日期应过滤，远期预测年份不应误杀');
  assert.equal(fresh[0].url, 'https://finance.example.com/forecast');

  console.log('[PASS] 未来发布日期会过滤，远期预测年份不会误杀');
}

function makeGraded(overrides: Partial<GradedSource> = {}): GradedSource {
  return {
    title: 'Micron Form 10-K',
    url: 'https://www.sec.gov/mu-10k',
    content: 'customer concentration summary',
    score: 1,
    tier: 'A',
    tierReason: '美国 SEC',
    domain: 'sec.gov',
    ...overrides,
  };
}

function makeSubQuestion(id: string, keywords: string[]): SubQuestion {
  return {
    id,
    question: `q-${id}`,
    searchQuery: `search-${id}`,
    focusKeywords: keywords,
    required: true,
    timeRange: 'year',
  };
}

// 用例 9：跨子问题 URL 去重后应合并 focusKeywords 并只保留一份 canonical source
function testDedupesSourcesAcrossSubQuestions() {
  const tenK = makeGraded({
    rawContent: `intro filler. ${'x'.repeat(900)} customer concentration ten largest customers. ${'y'.repeat(900)} suppliers raw materials.`,
    officialRaw: true,
    officialWindows: [{ text: 'customer only window', isIntro: false }],
  });

  const results = [
    {
      subQuestion: makeSubQuestion('customers', ['customer concentration', 'ten largest customers']),
      sources: [tenK],
    },
    {
      subQuestion: makeSubQuestion('suppliers', ['suppliers', 'raw materials']),
      sources: [{ ...tenK }],
    },
  ];

  const deduped = dedupeSourcesByUrl(results);

  assert.equal(deduped[0].sources[0], deduped[1].sources[0], '同一 URL 应共享 canonical source 引用');
  assert.ok(
    deduped[0].sources[0].content.includes('suppliers') ||
      deduped[0].sources[0].officialWindows?.some((w) => w.text.includes('suppliers')),
    '合并 keywords 后应重新整理出供应商相关窗口',
  );
  assert.equal(deduped[0].sources[0].rawContent, undefined, '去重整理后应清掉 rawContent');

  console.log('[PASS] 跨子问题 URL 去重并合并 keywords');
}

function testFilterToLatestFiscalQuarter() {
  const q3 = makeResult({
    title: 'Micron Technology Reports Third Quarter Fiscal 2026 Results',
    url: 'https://investors.micron.com/q3-fy26',
    publishedDate: '2026-06-24',
  });
  const q2Commentary = makeResult({
    title: 'Micron FQ2-26 earnings takeaways and preview',
    url: 'https://finance.example.com/fq2-preview',
    publishedDate: '2026-07-01',
  });

  const filtered = filterToLatestFiscalQuarter([q2Commentary, q3]);

  assert.equal(filtered.length, 1, '已有更高财季时应过滤掉旧财季来源');
  assert.equal(filtered[0].url, q3.url);

  console.log('[PASS] latest-earnings 只保留最高财季来源');
}

function testFiscalScorePrefersTitleOverBody() {
  const source = makeResult({
    title: 'Micron Technology Reports Third Quarter Fiscal 2026 Results',
    url: 'https://investors.micron.com/q3',
    content: 'Compared to second quarter fiscal 2026 results...',
  });

  assert.equal(fiscalQuarterScoreForSource(source), 20263, '标题财季应优先于正文里的旧季对比');

  console.log('[PASS] 财季评分优先看标题/URL');
}

function testEarningsFreshnessPrefersHigherFiscalQuarter() {
  const q3 = makeResult({
    title: 'Micron Q3 FY2026 Results',
    publishedDate: '2026-06-24',
  });
  const q2NewerArticle = makeResult({
    title: 'Micron Q2 FY2026 recap',
    publishedDate: '2026-07-01',
  });

  const sorted = [q2NewerArticle, q3].sort(
    (a, b) =>
      fiscalQuarterScoreForSource(b) * 1_000_000 -
      fiscalQuarterScoreForSource(a) * 1_000_000,
  );

  assert.equal(sorted[0].title, q3.title, '更高财季应排在更新的旧季点评之前');

  console.log('[PASS] 财季权重高于发布日期');
}

function testFqDashFormatScoresHighest() {
  const fq3Dash = makeResult({
    title: 'Micron FQ3-26 earnings: record revenue',
    url: 'https://finance.example.com/fq3-26-recap',
    content: 'Compared to FQ2-26, revenue grew...',
  });

  assert.equal(fiscalQuarterScoreForSource(fq3Dash), 20263, 'FQ3-26 标题应识别为最高财季');

  const label = detectLatestFiscalQuarterLabel([
    { title: 'Micron FQ2-26 preview', url: 'https://example.com/fq2' },
    { title: 'Micron FQ3-26 earnings beat', url: 'https://example.com/fq3' },
  ]);
  assert.equal(label, 'FQ3-26');

  console.log('[PASS] FQ{n}-{yy} 格式识别与最新财季标签');
}

function testRankEarningsSourcesPrefersIrOverSlides() {
  const ir = makeResult({
    title: 'Micron Technology Reports Third Quarter Fiscal 2026 Results',
    url: 'https://investors.micron.com/static-files/q3-fy26.pdf',
    content: 'Revenue of $41.46 billion. GAAP net income of $28.24 billion.',
    rawContent:
      'Fiscal Q3 2026 highlights Revenue of $41.46 billion versus $23.86 billion for the prior quarter. GAAP net income of $28.24 billion. Non-GAAP net income of $28.86 billion. Business Outlook net sales of $49.0 billion to $51.0 billion, non-GAAP EPS of $30.00 to $32.00.',
  });
  const slides = makeResult({
    title: 'Micron Q3 2026 slides: record margins',
    url: 'https://www.investing.com/news/company-news/micron-q3-2026-slides-record',
    content: 'Micron Q3 2026 slides summary without official numbers.',
    rawContent: 'Micron Q3 2026 slides summary without official numbers.',
  });

  const ranked = rankEarningsSources([slides, ir]);
  assert.equal(ranked[0].url, ir.url, 'IR 官方 PDF 应排在 slide 聚合页之前');

  console.log('[PASS] 业绩来源排序优先 IR/SEC');
}

function main() {
  testOfficialFirstAndKeepsUnique();
  testDedupesKeepsOfficialVersion();
  testCapsTotalMergedSources();
  testFiltersStaleDatedSources();
  testKeepsUndatedSources();
  testParsesChineseDates();
  testParsesEnglishEarningsDates();
  testFiltersFutureDatedSourcesButKeepsForecasts();
  testDedupesSourcesAcrossSubQuestions();
  testFilterToLatestFiscalQuarter();
  testFiscalScorePrefersTitleOverBody();
  testEarningsFreshnessPrefersHigherFiscalQuarter();
  testFqDashFormatScoresHighest();
  testRankEarningsSourcesPrefersIrOverSlides();
  console.log('\n全部通过 ✅');
}

main();
