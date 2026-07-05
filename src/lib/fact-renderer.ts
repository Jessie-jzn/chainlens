// 占位符渲染层：把报告里的 {{fact:ID}} 替换为 ledger 数值 + citation。
// 数字和 citation 都由渲染层生成，模型不再手写——数字错误和引用错位在架构上不可能。
// 流式场景下占位符可能被切在两个 delta 之间，transform 会缓冲可能未闭合的前缀。

import { buildFactIndex, renderFactValue } from './financial-ledger';
import type { FinancialFactLedger } from './financial-ledger';

const PLACEHOLDER_REGEX = /\{\{fact:([^}\n]{1,80})\}\}/g;
// 未闭合占位符最长可能长度（{{fact: + 80 字符 ID + }}），超过则认定不是占位符直接放行
const MAX_PENDING = 120;

export const UNRESOLVED_FACT_MARK = '⚠️[未收录事实:';

export type FactPlaceholderRenderer = {
  transform: (chunk: string) => string;
  flush: () => string;
  unresolvedIds: () => string[];
};

export function createFactPlaceholderRenderer(ledger: FinancialFactLedger): FactPlaceholderRenderer {
  const { byId } = buildFactIndex(ledger);
  const unresolved: string[] = [];
  let pending = '';

  const replaceAll = (text: string): string =>
    text.replace(PLACEHOLDER_REGEX, (_match, rawId: string) => {
      const id = rawId.trim();
      const fact = byId.get(id);
      if (!fact) {
        unresolved.push(id);
        return `${UNRESOLVED_FACT_MARK}${id}]`;
      }
      return `${renderFactValue(fact)}[${fact.evidenceId}·${fact.tier}级]`;
    });

  // 返回 [可放行文本, 需要继续缓冲的尾部]：尾部是可能未闭合的 '{{...' 前缀
  const splitHoldback = (text: string): [string, string] => {
    const tail = text.slice(-MAX_PENDING);
    const braceInTail = tail.lastIndexOf('{{');
    if (braceInTail !== -1) {
      const absolute = text.length - tail.length + braceInTail;
      if (!text.slice(absolute).includes('}}')) {
        return [text.slice(0, absolute), text.slice(absolute)];
      }
    }
    if (text.endsWith('{')) return [text.slice(0, -1), '{'];
    return [text, ''];
  };

  return {
    transform(chunk: string): string {
      pending += chunk;
      const replaced = replaceAll(pending);
      const [emit, hold] = splitHoldback(replaced);
      // 缓冲超长说明不是占位符（模型写了孤立的 '{{'），直接放行
      if (hold.length > MAX_PENDING) {
        pending = '';
        return emit + hold;
      }
      pending = hold;
      return emit;
    },
    flush(): string {
      const out = replaceAll(pending);
      pending = '';
      return out;
    },
    unresolvedIds(): string[] {
      return [...unresolved];
    },
  };
}

// 非流式一次性渲染（断点续跑的存量文本、测试用）
export function renderFactPlaceholders(
  text: string,
  ledger: FinancialFactLedger,
): { text: string; unresolvedIds: string[] } {
  const renderer = createFactPlaceholderRenderer(ledger);
  const rendered = renderer.transform(text) + renderer.flush();
  return { text: rendered, unresolvedIds: renderer.unresolvedIds() };
}
