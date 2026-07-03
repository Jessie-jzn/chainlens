'use client';

import { useCallback, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CitationBadge } from './CitationBadge';
import { remarkCitations } from '@/lib/markdown/citation-plugin';
import { formatEvidenceId } from '@/lib/evidence';
import type { EvidenceChunk } from '@/lib/evidence';

type Tier = 'A' | 'B' | 'C' | 'D';

type Source = {
  globalIndex: number;
  subQuestionId: string;
  title: string;
  url: string;
  content: string;
  publishedDate?: string;
  score: number;
  tier: Tier;
  tierReason: string;
  domain: string;
};

export function ReportRenderer({
  markdown,
  sources,
  evidenceChunks,
}: {
  markdown: string;
  sources: Source[];
  evidenceChunks: EvidenceChunk[];
}) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 2000);
    } catch {
      setCopyState('failed');
      window.setTimeout(() => setCopyState('idle'), 2000);
    }
  }, [markdown]);

  const sourceMap = new Map<number, Source>();
  sources.forEach((s) => sourceMap.set(s.globalIndex, s));
  const evidenceMap = new Map<string, EvidenceChunk>();
  evidenceChunks.forEach((chunk) => evidenceMap.set(chunk.evidenceId, chunk));

  return (
    <div
      style={{
        marginTop: 24,
        border: '1px solid #e8e8e8',
        borderRadius: 8,
        overflow: 'hidden',
        background: '#fff',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          alignItems: 'center',
          padding: '8px 12px',
          borderBottom: '1px solid #eee',
          background: '#fafafa',
        }}
      >
        <button
          type="button"
          onClick={handleCopy}
          disabled={!markdown.trim()}
          style={{
            padding: '5px 12px',
            fontSize: 12,
            color: copyState === 'copied' ? '#0a7f3f' : copyState === 'failed' ? '#b71c1c' : '#444',
            background: '#fff',
            border: '1px solid #ddd',
            borderRadius: 4,
            cursor: markdown.trim() ? 'pointer' : 'not-allowed',
            opacity: markdown.trim() ? 1 : 0.5,
          }}
        >
          {copyState === 'copied'
            ? '已复制'
            : copyState === 'failed'
              ? '复制失败'
              : '一键复制报告'}
        </button>
      </div>
      <div className="report">
        <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkCitations]}
        components={{
          cite: ({ ...props }) => {
            const indexStr = (props as Record<string, unknown>)['data-index'] as string | undefined;
            const chunkStr = (props as Record<string, unknown>)['data-chunk'] as string | undefined;
            const tier = (props as Record<string, unknown>)['data-tier'] as Tier | undefined;
            if (!indexStr || !tier) return null;

            const index = parseInt(indexStr, 10);
            const chunkIndex = chunkStr ? parseInt(chunkStr, 10) : undefined;
            const evidenceId =
              chunkIndex !== undefined && !Number.isNaN(chunkIndex)
                ? formatEvidenceId(index, chunkIndex)
                : undefined;
            const source = sourceMap.get(index) ?? null;
            const evidence = evidenceId ? evidenceMap.get(evidenceId) ?? null : null;
            return (
              <CitationBadge
                index={index}
                chunkIndex={chunkIndex}
                tier={tier}
                source={source}
                evidence={evidence}
              />
            );
          },
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
        }}
      >
        {markdown}
      </ReactMarkdown>
      </div>
    </div>
  );
}
