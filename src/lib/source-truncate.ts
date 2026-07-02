type TruncateInput = {
  title: string;
  content: string;
  publishedDate?: string;
  dateInfo?: { date: string; source: string };
};

function extractKeywordSnippets(content: string, keywords: string[], radius = 120): string[] {
  const snippets: string[] = [];
  const lower = content.toLowerCase();

  for (const kw of keywords) {
    const kwLower = kw.toLowerCase();
    let pos = lower.indexOf(kwLower);
    while (pos !== -1 && snippets.length < 4) {
      const start = Math.max(0, pos - radius);
      const end = Math.min(content.length, pos + kw.length + radius);
      snippets.push(content.slice(start, end).trim());
      pos = lower.indexOf(kwLower, pos + kw.length);
    }
  }

  return snippets;
}

// 来源入 prompt 前截断：标题 + 日期 + 前 N 字 + 关键词附近片段
export function truncateSourceForPrompt(
  source: TruncateInput,
  options: { maxChars?: number; keywords?: string[] } = {},
): string {
  const maxChars = options.maxChars ?? 600;
  const keywords = options.keywords ?? [];

  let body = source.content;
  const snippets = extractKeywordSnippets(body, keywords);
  if (snippets.length > 0) {
    body = snippets.join('\n…\n');
  }

  if (body.length > maxChars) {
    body = `${body.slice(0, maxChars)}…`;
  }

  const date =
    source.publishedDate ??
    (source.dateInfo?.source !== 'unknown' ? source.dateInfo?.date : undefined);
  const dateLine = date ? `日期: ${date}\n` : '';

  return `标题: ${source.title}\n${dateLine}内容: ${body}`;
}
