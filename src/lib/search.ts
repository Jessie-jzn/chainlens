// Tavily 搜索封装。返回结构化结果，供 LLM 阅读。

export type SearchResult = {
  title: string;
  url: string;
  content: string;
  publishedDate?: string;
  score: number;
};

// Tavily 支持的时间窗。我们再加个 'all' 表示不限。
export type TimeRange = 'day' | 'week' | 'month' | '3months' | '6months' | 'year' | 'all';

export type SearchOptions = {
  maxResults?: number;
  searchDepth?: 'basic' | 'advanced';
  timeRange?: TimeRange;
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

  const { maxResults = 8, searchDepth = 'basic', timeRange = 'year' } = options;

  const body: Record<string, unknown> = {
    api_key: apiKey,
    query,
    search_depth: searchDepth,
    max_results: maxResults,
    include_answer: false,
    include_raw_content: false,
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
      published_date?: string;
      score: number;
    }>;
  };

  return data.results.map((r) => ({
    title: r.title,
    url: r.url,
    content: r.content,
    publishedDate: r.published_date,
    score: r.score,
  }));
}
