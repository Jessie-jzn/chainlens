'use client';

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
  const sourceMap = new Map<number, Source>();
  sources.forEach((s) => sourceMap.set(s.globalIndex, s));
  const evidenceMap = new Map<string, EvidenceChunk>();
  evidenceChunks.forEach((chunk) => evidenceMap.set(chunk.evidenceId, chunk));

  return (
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
  );
}
