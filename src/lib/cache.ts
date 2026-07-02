// 进程内 TTL 缓存。同实例内复用搜索结果和 URL 分级，省 Tavily / LLM 调用。

type CacheEntry<T> = { value: T; expiresAt: number };

export class TTLCache<T> {
  private map = new Map<string, CacheEntry<T>>();

  constructor(
    private ttlMs: number,
    private maxSize: number,
  ) {}

  get(key: string): T | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.map.size >= this.maxSize) {
      const oldest = this.map.keys().next().value;
      if (oldest) this.map.delete(oldest);
    }
    this.map.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }
}

export function cacheKey(...parts: string[]): string {
  return parts.join('::');
}

// 搜索：30 分钟
export const searchCache = new TTLCache<import('./search').SearchResult[]>(30 * 60 * 1000, 200);

// URL 分级：24 小时
export type CachedGrade = {
  tier: import('./grader').Tier;
  tierReason: string;
  domain: string;
};

export const gradeCache = new TTLCache<CachedGrade>(24 * 60 * 60 * 1000, 500);
