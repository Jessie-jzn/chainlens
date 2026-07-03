'use client';

import { useEffect, useRef, useState } from 'react';
import { formatEvidenceId } from '@/lib/evidence';
import type { EvidenceChunk } from '@/lib/evidence';

function renderDate(info?: { date: string; source: 'metadata' | 'inferred' | 'unknown' }) {
  if (!info || info.source === 'unknown' || !info.date) {
    return <span style={{ color: '#999' }}>📅 日期未知</span>;
  }
  const isOld = checkOld(info.date);
  const prefix = info.source === 'metadata' ? '📅' : '📅 约';
  const label = info.source === 'inferred' ? '（推断）' : '';
  return (
    <>
      <span>
        {prefix} {info.date}
        {label}
      </span>
      {isOld && (
        <span style={{ marginLeft: 8, color: '#b71c1c', fontWeight: 600 }}>
          ⚠️ 较旧
        </span>
      )}
    </>
  );
}

function checkOld(date: string): boolean {
  try {
    // 格式可能是 YYYY 或 YYYY-MM 或 YYYY-MM-DD
    const parts = date.split('-');
    const year = parseInt(parts[0], 10);
    const month = parts[1] ? parseInt(parts[1], 10) : 6; // 没月份按年中算
    if (isNaN(year)) return false;
    const sourceDate = new Date(year, month - 1, 1);
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
    return sourceDate < oneYearAgo;
  } catch {
    return false;
  }
}

type Tier = 'A' | 'B' | 'C' | 'D';

type Source = {
  globalIndex: number;
  title: string;
  url: string;
  content: string;
  publishedDate?: string;
  tier: Tier;
  tierReason: string;
  dateInfo?: {
    date: string;
    source: 'metadata' | 'inferred' | 'unknown';
  };
};

// 直接复用 evidence.ts 的类型，避免手写副本和源头定义漂移
type Evidence = EvidenceChunk;

const TIER_STYLES: Record<Tier, { bg: string; text: string; border: string }> = {
  A: { bg: '#e6f4ea', text: '#0a7f3f', border: '#34a853' },
  B: { bg: '#e8f0fe', text: '#1a56db', border: '#4285f4' },
  C: { bg: '#fef7e0', text: '#9a6700', border: '#fbbc04' },
  D: { bg: '#fce8e6', text: '#b71c1c', border: '#ea4335' },
};

export function CitationBadge({
  index,
  chunkIndex,
  tier,
  source,
  evidence,
}: {
  index: number;
  chunkIndex?: number;
  tier: Tier;
  source: Source | null;
  evidence: Evidence | null;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      const target = e.target as Node;
      if (
        ref.current &&
        !ref.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  const style = TIER_STYLES[tier];
  // chunkIndex 显式判断 undefined，而不是用真值判断——chunkIndex 理论上不会是 0，
  // 但一旦 LLM 引用了不存在的 [3-00·B] 这种边界值，真值判断会把它误当成旧格式渲染，
  // 掩盖了「引用了一个无效证据块」这个事实。
  const hasChunkRef = chunkIndex !== undefined;
  const label = hasChunkRef ? `${formatEvidenceId(index, chunkIndex)}·${tier}` : `${index}·${tier}`;
  // 引用指定了具体证据块、但该块在 evidenceMap 里找不到（例如引用了 3-99 这种不存在的块号）：
  // 即使 source 本身存在，也不能静默 fallback 展示整条 source——那样会掩盖一次真实的引用错误。
  const chunkMissing = hasChunkRef && !evidence;
  const hasTarget = !chunkMissing && Boolean(evidence || source);
  const reason = evidence?.tierReason ?? source?.tierReason;
  const title = evidence?.title ?? source?.title;
  const url = evidence?.url ?? source?.url;
  const content = evidence?.text ?? source?.content;

  return (
    <span style={{ position: 'relative', display: 'inline' }} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          display: 'inline-block',
          padding: '1px 6px',
          margin: '0 2px',
          fontSize: '11px',
          fontWeight: 600,
          background: style.bg,
          color: style.text,
          border: `1px solid ${style.border}`,
          borderRadius: '10px',
          cursor: hasTarget ? 'pointer' : 'help',
          verticalAlign: 'baseline',
          lineHeight: '1.4',
          fontFamily: 'system-ui, sans-serif',
        }}
        title={hasTarget ? '点击查看来源' : '该来源不在本次资料中（可能为 LLM 引用错误）'}
      >
        {label}
      </button>

      {open && (
        // 注意：这个浮层最终会被渲染在 Markdown 的 <p> 内部（见 ReportRenderer 里
        // <cite>/<CitationBadge> 的插入位置），<p> 只允许 phrasing content，不能嵌套 <div>。
        // 之前这里全用 <div> 会被浏览器强制提前闭合 <p>，导致真实 DOM 和 React 虚拟 DOM
        // 对不上，出现 hydration 报错。这里统一换成 <span> + display:flex/block 保持视觉不变。
        <span
          ref={popoverRef}
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            marginTop: 6,
            zIndex: 100,
            width: 380,
            maxWidth: '90vw',
            background: '#fff',
            border: '1px solid #ddd',
            borderRadius: 6,
            padding: 12,
            fontSize: 12,
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            lineHeight: 1.5,
            display: 'block',
          }}
        >
          {hasTarget ? (
            <>
              <span
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'start',
                  gap: 8,
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    padding: '2px 6px',
                    background: style.bg,
                    color: style.text,
                    border: `1px solid ${style.border}`,
                    borderRadius: 3,
                    flexShrink: 0,
                  }}
                >
                  {tier} 级 · {reason}
                </span>
                <button
                  onClick={() => setOpen(false)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 16,
                    color: '#999',
                    padding: 0,
                    lineHeight: 1,
                  }}
                  aria-label="关闭引用详情"
                >
                  ×
                </button>
              </span>
              {evidence && (
                <span style={{ display: 'block', fontSize: 11, color: '#555', marginTop: 6 }}>
                  证据块 [{evidence.evidenceId}]
                </span>
              )}
              <span style={{ display: 'block', fontWeight: 600, margin: '6px 0', color: '#222' }}>
                {title}
              </span>
              <span style={{ display: 'block', color: '#888', fontSize: 11, marginBottom: 4 }}>
                {renderDate(source?.dateInfo)}
              </span>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: '#0070f3',
                  textDecoration: 'none',
                  fontSize: 11,
                  display: 'block',
                  marginBottom: 8,
                  wordBreak: 'break-all',
                }}
              >
                {url}
              </a>
              <span
                style={{
                  display: 'block',
                  background: evidence ? '#fffdf5' : '#f7f7f7',
                  padding: 8,
                  borderRadius: 4,
                  color: '#444',
                  maxHeight: 160,
                  overflowY: 'auto',
                  border: evidence ? '1px solid #fbbc04' : 'none',
                }}
              >
                {content}
              </span>
            </>
          ) : (
            <span style={{ display: 'block', color: '#b71c1c' }}>
              {chunkMissing
                ? `⚠️ 证据块 [${label}] 不存在（第 ${index} 份资料本身在资料中，但没有第 ${chunkIndex} 段）。LLM 可能引用错误。`
                : `⚠️ 来源 [${label}] 不在本次资料中。LLM 可能引用错误。`}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
