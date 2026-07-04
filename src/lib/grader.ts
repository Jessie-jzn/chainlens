// 来源分级。先用域名规则秒判，覆盖不到的用 LLM 兜底。
// A: 一手权威（公告、官方数据）
// B: 高可信二手（财新、路透、券商正式研报）
// C: 一般财经媒体（新浪财经、36kr、东方财富）
// D: 聚合/社区/自媒体（雪球、datayes 推文、知乎、不认识的小站）

import { resolveGraderProvider, streamLLM } from './llm';
import { gradeCache } from './cache';
import type { SearchResult } from './search';

export type Tier = 'A' | 'B' | 'C' | 'D';

export type GradedSource = SearchResult & {
  tier: Tier;
  tierReason: string;
  domain: string;
};

// 规则白名单。后续可以挪到配置文件或数据库，现在先 hard-code。
const DOMAIN_TIERS: Record<string, { tier: Tier; reason: string }> = {
  // ===== A 级：一手权威 =====
  'sse.com.cn': { tier: 'A', reason: '上交所官方' },
  'szse.cn': { tier: 'A', reason: '深交所官方' },
  'bse.cn': { tier: 'A', reason: '北交所官方' },
  'cninfo.com.cn': { tier: 'A', reason: '巨潮资讯（监管指定披露平台）' },
  'hkexnews.hk': { tier: 'A', reason: '港交所披露易' },
  'sec.gov': { tier: 'A', reason: '美国 SEC' },
  'stats.gov.cn': { tier: 'A', reason: '国家统计局' },
  'pbc.gov.cn': { tier: 'A', reason: '央行' },
  'csrc.gov.cn': { tier: 'A', reason: '证监会' },
  'miit.gov.cn': { tier: 'A', reason: '工信部' },
  'ndrc.gov.cn': { tier: 'A', reason: '发改委' },
  'investors.micron.com': { tier: 'A', reason: '美光投资者关系官网' },
  'micron.com': { tier: 'A', reason: '美光官网' },

  // ===== B 级：高可信二手 =====
  'caixin.com': { tier: 'B', reason: '财新' },
  'reuters.com': { tier: 'B', reason: '路透' },
  'bloomberg.com': { tier: 'B', reason: '彭博' },
  'wsj.com': { tier: 'B', reason: '华尔街日报' },
  'ft.com': { tier: 'B', reason: '金融时报' },
  'nikkei.com': { tier: 'B', reason: '日经' },
  'yicai.com': { tier: 'B', reason: '第一财经' },
  'cls.cn': { tier: 'B', reason: '财联社' },
  'stcn.com': { tier: 'B', reason: '证券时报' },
  'cs.com.cn': { tier: 'B', reason: '中国证券报' },
  'cnstock.com': { tier: 'B', reason: '上海证券报' },
  'hibor.com.cn': { tier: 'B', reason: '慧博研报（券商研报库）' },
  'research.cicc.com': { tier: 'B', reason: '中金研究' },

  // ===== C 级：一般财经媒体 =====
  'sina.com.cn': { tier: 'C', reason: '新浪财经' },
  'finance.sina.com.cn': { tier: 'C', reason: '新浪财经' },
  '163.com': { tier: 'C', reason: '网易' },
  'qq.com': { tier: 'C', reason: '腾讯网' },
  '36kr.com': { tier: 'C', reason: '36 氪' },
  // 东方财富的财富号是 UGC 自媒体，必须先于 eastmoney.com 主域规则匹配
  'caifuhao.eastmoney.com': { tier: 'D', reason: '东方财富财富号（自媒体）' },
  'eastmoney.com': { tier: 'C', reason: '东方财富（资讯部分）' },
  '21jingji.com': { tier: 'C', reason: '21 世纪经济报道' },
  'jiemian.com': { tier: 'C', reason: '界面新闻' },
  'huxiu.com': { tier: 'C', reason: '虎嗅' },
  'ithome.com': { tier: 'C', reason: 'IT 之家' },
  'cnbeta.com.tw': { tier: 'C', reason: 'cnBeta' },
  'tmtpost.com': { tier: 'C', reason: '钛媒体' },
  'eet-china.com': { tier: 'C', reason: '电子工程专辑' },
  'semiinsights.com': { tier: 'C', reason: '半导体行业观察' },
  'trendforce.com': { tier: 'B', reason: 'TrendForce 集邦咨询' },
  'omdia.com': { tier: 'B', reason: 'Omdia 行业研究' },
  'counterpointresearch.com': { tier: 'B', reason: 'Counterpoint Research' },
  'fxbaogao.com': { tier: 'C', reason: '发现报告（研报聚合平台，非一手来源）' },

  // ===== D 级：聚合 / 社区 / 自媒体 =====
  'datayes.com': { tier: 'D', reason: '萝卜投研社区' },
  'xueqiu.com': { tier: 'D', reason: '雪球社区' },
  'guba.eastmoney.com': { tier: 'D', reason: '东方财富股吧' },
  'zhihu.com': { tier: 'D', reason: '知乎' },
  'baijiahao.baidu.com': { tier: 'D', reason: '百家号（自媒体）' },
  'sohu.com': { tier: 'D', reason: '搜狐号（自媒体为主）' },
  'weixin.qq.com': { tier: 'D', reason: '微信公众号（来源混杂）' },
  'mp.weixin.qq.com': { tier: 'D', reason: '微信公众号（来源混杂）' },
  'toutiao.com': { tier: 'D', reason: '今日头条' },
  'jianshu.com': { tier: 'D', reason: '简书' },
  'csdn.net': { tier: 'D', reason: 'CSDN' },
};

// 提取域名，去掉子域前缀（除非白名单里特别指定了子域）
function extractDomain(url: string): string {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    const noWww = hostname.replace(/^www\./, '');

    // 优先级 1：精确匹配完整域名（含子域，例如 caifuhao.eastmoney.com）
    if (DOMAIN_TIERS[hostname]) return hostname;
    if (DOMAIN_TIERS[noWww]) return noWww;

    // 优先级 2：逐级向上回溯，匹配父域名
    // 例如 a.b.eastmoney.com → b.eastmoney.com → eastmoney.com
    const parts = noWww.split('.');
    for (let i = 1; i < parts.length - 1; i++) {
      const candidate = parts.slice(i).join('.');
      if (DOMAIN_TIERS[candidate]) return candidate;
    }

    return noWww;
  } catch {
    return 'unknown';
  }
}

// 规则分级：能命中白名单的直接返回，否则返回 null（交给 LLM）
function gradeByRule(url: string): { tier: Tier; reason: string; domain: string } | null {
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    if (/^(investors?|ir)\./.test(hostname)) {
      return { tier: 'A', reason: '公司投资者关系官网', domain: hostname };
    }
  } catch {
    // fall through to normal domain matching
  }

  const domain = extractDomain(url);
  const hit = DOMAIN_TIERS[domain];
  if (hit) return { ...hit, domain };
  return null;
}

// LLM 兜底分级。一次批量处理多条，省 token。
async function gradeByLLM(
  sources: Array<{ index: number; title: string; url: string; domain: string; snippet: string }>,
): Promise<Array<{ index: number; tier: Tier; reason: string }>> {
  if (sources.length === 0) return [];

  const prompt = `你是产业研究的资料评级员。请给下面每条来源打分（A/B/C/D），用于产业链研究：

A = 一手权威（上市公司公告、官方政府数据、交易所披露）
B = 高可信二手（财新/路透/彭博/知名券商正式研报）
C = 一般财经媒体（持有正规牌照的财经网站、专业行业媒体）
D = 聚合内容 / 社区贴 / 自媒体 / 来源不明小站

判断时综合考虑：
- 域名是否为知名权威机构
- 标题/摘要是否像正式新闻/公告，还是像营销稿/个人观点
- 内容是否有原始数据，还是只是转述

严格只返回 JSON 数组，不要解释。格式：
[{"index": 0, "tier": "B", "reason": "财新报道"}, ...]

待评级来源：
${sources.map((s) => `[${s.index}] 域名:${s.domain} 标题:${s.title}\n摘要:${s.snippet.slice(0, 200)}`).join('\n\n')}`;

  let raw = '';
  for await (const chunk of streamLLM(
    [
      { role: 'system', content: '你是严格的资料评级员，只返回 JSON。' },
      { role: 'user', content: prompt },
    ],
    resolveGraderProvider(),
  )) {
    raw += chunk;
  }

  // 提取 JSON
  const match = raw.match(/\[[\s\S]*\]/);
  if (!match) {
    // LLM 没返回 JSON，全部降级为 D
    return sources.map((s) => ({ index: s.index, tier: 'D' as Tier, reason: 'LLM 评级失败，保守降级' }));
  }

  try {
    const parsed = JSON.parse(match[0]) as Array<{ index: number; tier: Tier; reason: string }>;
    // 校验 tier 合法
    return parsed.map((p) => ({
      index: p.index,
      tier: (['A', 'B', 'C', 'D'].includes(p.tier) ? p.tier : 'D') as Tier,
      reason: p.reason || 'LLM 评级',
    }));
  } catch {
    return sources.map((s) => ({ index: s.index, tier: 'D' as Tier, reason: 'LLM 评级解析失败' }));
  }
}

// 主入口：批量给一组搜索结果分级（同 URL 走缓存）
export async function gradeSources(sources: SearchResult[]): Promise<GradedSource[]> {
  const results: Array<GradedSource | null> = sources.map((s) => {
    const cached = gradeCache.get(s.url);
    if (cached) {
      return { ...s, tier: cached.tier, tierReason: cached.tierReason, domain: cached.domain };
    }
    return null;
  });

  const needRuleOrLLM: number[] = [];
  results.forEach((r, i) => {
    if (r === null) needRuleOrLLM.push(i);
  });

  if (needRuleOrLLM.length === 0) return results as GradedSource[];

  // 先用规则秒判（仅未缓存的）
  const ruleResults: Array<GradedSource | null> = needRuleOrLLM.map((i) => {
    const s = sources[i];
    const rule = gradeByRule(s.url);
    if (!rule) return null;
    const graded = { ...s, tier: rule.tier, tierReason: rule.reason, domain: rule.domain };
    gradeCache.set(s.url, { tier: rule.tier, tierReason: rule.reason, domain: rule.domain });
    return graded;
  });

  // 收集需要 LLM 评级的
  const needLLM: Array<{ index: number; title: string; url: string; domain: string; snippet: string }> = [];
  needRuleOrLLM.forEach((origIdx, j) => {
    const ruleResult = ruleResults[j];
    if (ruleResult) {
      results[origIdx] = ruleResult;
      return;
    }
    needLLM.push({
      index: origIdx,
      title: sources[origIdx].title,
      url: sources[origIdx].url,
      domain: extractDomain(sources[origIdx].url),
      snippet: sources[origIdx].content,
    });
  });

  // LLM 批量评级
  const llmInput = needLLM.map((item) => ({
    index: item.index,
    title: item.title,
    url: item.url,
    domain: item.domain,
    snippet: item.snippet,
  }));
  const llmResults = await gradeByLLM(llmInput);
  const llmMap = new Map(llmResults.map((r) => [r.index, r]));

  for (const item of needLLM) {
    const s = sources[item.index];
    const llmResult = llmMap.get(item.index);
    const tier = llmResult?.tier || 'D';
    const tierReason = llmResult?.reason || '未评级';
    const domain = extractDomain(s.url);
    const graded = { ...s, tier, tierReason, domain };
    gradeCache.set(s.url, { tier, tierReason, domain });
    results[item.index] = graded;
  }

  return results as GradedSource[];
}
