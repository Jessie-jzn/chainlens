// 从标题/内容文本中推断年份。当 Tavily 不返回 publishedDate 时作为 fallback。
// 注意：这是"推断"不是"事实"。前端必须明确标注"推断"二字，不能让用户误以为是真发布日期。

export type DateInfo = {
  date: string; // ISO 格式日期 YYYY-MM-DD 或 YYYY-MM
  source: 'metadata' | 'inferred' | 'unknown'; // 来自元数据 / 推断 / 未知
};

// 抽取 YYYY 年 MM 月 的模式
const YEAR_MONTH_REGEX = /(20\d{2})\s*年\s*(\d{1,2})\s*月/g;
// 抽取仅 YYYY 年
const YEAR_REGEX = /(20\d{2})\s*年/g;
// ISO 格式 2025-01 或 2025/01
const ISO_LIKE_REGEX = /(20\d{2})[-\/](\d{1,2})/g;

export function inferDate(text: string, publishedDate?: string): DateInfo {
  // 优先用 Tavily 返回的真实日期
  if (publishedDate) {
    return { date: publishedDate, source: 'metadata' };
  }

  // 从文本里找所有年月组合，取最大的（最新的）
  // 注意：取最大有个 trap——文章可能引用"展望 2030 年"这种未来词
  // 解决：限定不超过当前年 + 1（允许明年的预测，但不允许遥远未来）
  const now = new Date();
  const currentYear = now.getFullYear();
  const maxAllowedYear = currentYear + 1;

  const candidates: Array<{ year: number; month: number }> = [];

  let match: RegExpExecArray | null;
  YEAR_MONTH_REGEX.lastIndex = 0;
  while ((match = YEAR_MONTH_REGEX.exec(text)) !== null) {
    const y = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    if (y >= 2020 && y <= maxAllowedYear && m >= 1 && m <= 12) {
      candidates.push({ year: y, month: m });
    }
  }

  ISO_LIKE_REGEX.lastIndex = 0;
  while ((match = ISO_LIKE_REGEX.exec(text)) !== null) {
    const y = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    if (y >= 2020 && y <= maxAllowedYear && m >= 1 && m <= 12) {
      candidates.push({ year: y, month: m });
    }
  }

  // 仅年份（精度低，备选）
  if (candidates.length === 0) {
    YEAR_REGEX.lastIndex = 0;
    while ((match = YEAR_REGEX.exec(text)) !== null) {
      const y = parseInt(match[1], 10);
      if (y >= 2020 && y <= maxAllowedYear) {
        candidates.push({ year: y, month: 0 }); // 0 表示只有年份，没有月
      }
    }
  }

  if (candidates.length === 0) {
    return { date: '', source: 'unknown' };
  }

  // 取最大的年月组合
  candidates.sort((a, b) => {
    if (a.year !== b.year) return b.year - a.year;
    return b.month - a.month;
  });
  const best = candidates[0];

  const date = best.month === 0 ? `${best.year}` : `${best.year}-${String(best.month).padStart(2, '0')}`;

  return { date, source: 'inferred' };
}
