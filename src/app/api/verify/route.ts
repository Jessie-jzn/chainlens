import {
  deepVerifyReport,
  type VerificationResult,
  type VerifySource,
} from '@/lib/verifier';
import type { EvidenceChunk } from '@/lib/evidence';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: Request) {
  const { report, sources, evidenceChunks } = (await req.json()) as {
    report?: string;
    sources?: VerifySource[];
    evidenceChunks?: EvidenceChunk[];
  };

  if (!report?.trim()) {
    return Response.json({ error: 'Missing report' }, { status: 400 });
  }
  if (!sources?.length) {
    return Response.json({ error: 'Missing sources' }, { status: 400 });
  }

  const promptSources = sources.filter((s) => s.globalIndex > 0);

  try {
    const result: VerificationResult = await deepVerifyReport(report, promptSources, evidenceChunks ?? []);
    return Response.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '核查异常';
    return Response.json(
      {
        totalChecked: 0,
        issuesFound: 0,
        issues: [],
        summary: `深度核查失败：${msg}`,
        mode: 'deep',
      } satisfies VerificationResult,
      { status: 500 },
    );
  }
}
