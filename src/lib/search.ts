// Tavily 搜索封装。返回结构化结果，供 LLM 阅读。

import type { CuratedWindow } from './official-content';

export type SearchResult = {
  title: string;
  url: string;
  content: string;
  // Tavily include_raw_content:true 时返回的网页全文（未截断）。
  // 只有"官方优先"检索才会开启，普通检索仍为 undefined 以控制成本。
  rawContent?: string;
  // planner.ts 用 rawContent + 关键词定位整理出更聚焦的 content 后会清掉 rawContent
  // （避免整段原文塞进 SSE 推给前端），但留这个标记，让 evidence.ts 切块时知道
  // "这条 source 经过官方原文整理，按窗口分别切块"。
  officialRaw?: boolean;
  // 官方原文整理后的结构化窗口；切块时按窗口分别处理，避免跨窗口伪连续切句。
  officialWindows?: CuratedWindow[];
  publishedDate?: string;
  score: number;
};

// Tavily 支持的时间窗。我们再加个 'all' 表示不限。
export type TimeRange = 'day' | 'week' | 'month' | '3months' | '6months' | 'year' | 'all';

export type SearchOptions = {
  maxResults?: number;
  searchDepth?: 'basic' | 'advanced';
  timeRange?: TimeRange;
  // 开启后 Tavily 会连带抓取网页全文（raw_content），而不是只给几百字摘要。
  // 对 SEC 10-K / 年报这类长文档很关键——摘要往往只覆盖开头，抓不到分部营收/客户集中度等深处内容。
  // 默认关闭：全文抓取更贵更慢，只在"官方优先"检索里按需开启。
  includeRawContent?: boolean;
  signal?: AbortSignal;
};

type TavilyTimeParams = {
  time_range?: string;
  start_date?: string;
  end_date?: string;
};

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// TimeRange → Tavily 参数。3/6 月无对应 time_range 档，用 start_date/end_date 精确过滤。
function mapTimeRangeToTavily(range: TimeRange): TavilyTimeParams {
  const today = new Date();

  switch (range) {
    case 'day':
    case 'week':
    case 'month':
    case 'year':
      return { time_range: range };
    case '3months': {
      const start = new Date(today);
      start.setMonth(start.getMonth() - 3);
      return { start_date: formatDate(start), end_date: formatDate(today) };
    }
    case '6months': {
      const start = new Date(today);
      start.setMonth(start.getMonth() - 6);
      return { start_date: formatDate(start), end_date: formatDate(today) };
    }
    case 'all':
      return {};
  }
}

export async function tavilySearch(
  query: string,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error('Missing TAVILY_API_KEY');

  const {
    maxResults = 8,
    searchDepth = 'basic',
    timeRange = 'year',
    includeRawContent = false,
    signal,
  } = options;

  const body: Record<string, unknown> = {
    api_key: apiKey,
    query,
    search_depth: searchDepth,
    max_results: maxResults,
    include_answer: false,
    include_raw_content: includeRawContent,
  };

  const tavilyTime = mapTimeRangeToTavily(timeRange);
  if (tavilyTime.time_range) {
    body.time_range = tavilyTime.time_range;
  }
  if (tavilyTime.start_date) {
    body.start_date = tavilyTime.start_date;
  }
  if (tavilyTime.end_date) {
    body.end_date = tavilyTime.end_date;
  }

  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Tavily API ${res.status}: ${text}`);
  }

  const data = (await res.json()) as {
    results: Array<{
      title: string;
      url: string;
      content: string;
      raw_content?: string | null;
      published_date?: string;
      score: number;
    }>;
  };

  return data.results.map((r) => ({
    title: r.title,
    url: r.url,
    content: r.content,
    rawContent: r.raw_content ?? undefined,
    publishedDate: r.published_date,
    score: r.score,
  }));
}
