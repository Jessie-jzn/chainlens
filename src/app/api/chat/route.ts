import { streamLLM, type LLMMessage, type LLMProvider } from '@/lib/llm';
import { classify } from '@/lib/classifier';
import { getSkillById } from '@/lib/skills';
import { renderAllSubQuestions } from '@/lib/skills/types';
import { buildReportPrompt } from '@/lib/skills/prompt-builder';
import {
  searchAllSubQuestions,
  filterForLLM,
  dedupeSourcesByUrl,
  formatEvidenceForPrompt,
  buildDisplaySources,
  countByTier,
  type FlatSource,
} from '@/lib/planner';
import {
  checkCitationIntegrity,
  sampleVerifyReport,
  mergeVerificationResults,
} from '@/lib/verifier';
import { checkFinancialSanity } from '@/lib/financial-sanity';
import { appendDecisionFrameworkSection } from '@/lib/decision-framework';
import type { ResearchCheckpoint, ResumePhase } from '@/lib/research-checkpoint';
import type { GradedSource, Tier } from '@/lib/grader';
import type { EvidenceChunk } from '@/lib/evidence';
import type { Skill, SubQuestion } from '@/lib/skills/types';

export const runtime = 'nodejs';
export const maxDuration = 240;

type SSEEvent =
  | { type: 'status'; message: string }
  | {
      type: 'classified';
      skillName: string;
      skillId: string;
      topic: string;
      subQuestions: SubQuestion[];
    }
  | { type: 'search-progress'; completed: number; total: number; latestId: string }
  | { type: 'graded'; tierCounts: Record<Tier, number>; filteredCount: number }
  | {
      type: 'sources';
      sources: Array<GradedSource & { globalIndex: number; subQuestionId: string }>;
      evidenceChunks: EvidenceChunk[];
      sourcesText: string;
    }
  | { type: 'delta'; text: string }
  | { type: 'report-done' }
  | { type: 'verification'; result: import('@/lib/verifier').VerificationResult; mode: 'quick' }
  | { type: 'error'; message: string }
  | { type: 'done' };

type ChatRequestBody = {
  question: string;
  skillId?: string;
  provider?: LLMProvider;
  customSkills?: Skill[];
  resumeFrom?: ResumePhase;
  checkpoint?: ResearchCheckpoint;
};

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
}

function resolveSkill(body: ChatRequestBody): {
  skill: Skill;
  topic: string;
  subQuestions: SubQuestion[];
} {
  const customSkills = body.customSkills ?? [];
  if (body.checkpoint) {
    const skill = getSkillById(body.checkpoint.skillId, customSkills);
    if (!skill) throw new Error(`Skill 不存在: ${body.checkpoint.skillId}`);
    return {
      skill,
      topic: body.checkpoint.topic,
      subQuestions: body.checkpoint.subQuestions,
    };
  }
  const { skill, topic } = classify(body.question, body.skillId, customSkills);
  return { skill, topic, subQuestions: renderAllSubQuestions(skill, topic) };
}

function loadCheckpointSources(checkpoint: ResearchCheckpoint): {
  sourcesText: string;
  promptSources: FlatSource[];
  evidenceChunks: EvidenceChunk[];
} {
  const sourcesText = checkpoint.sourcesText?.trim() ?? '';
  const promptSources = (checkpoint.sources ?? []).filter(
    (s) => s.globalIndex > 0,
  ) as FlatSource[];
  const evidenceChunks = checkpoint.evidenceChunks ?? [];
  if (!sourcesText || promptSources.length === 0) {
    throw new Error('断点资料不完整，请重新开始研究');
  }
  return { sourcesText, promptSources, evidenceChunks };
}

async function runSearchPhase(
  subQuestions: SubQuestion[],
  send: (event: SSEEvent) => void,
  signal: AbortSignal,
) {
  send({ type: 'status', message: `搜索 ${subQuestions.length} 个子问题并对资料分级...` });
  const { results, garbageRemoved } = await searchAllSubQuestions(
    subQuestions,
    (completed, total, latestId) => {
      send({ type: 'search-progress', completed, total, latestId });
    },
  );
  if (garbageRemoved > 0) {
    send({ type: 'status', message: `已过滤 ${garbageRemoved} 条乱码资料` });
  }
  throwIfAborted(signal);

  const tierCounts = countByTier(results);
  const filtered = filterForLLM(results);
  send({ type: 'graded', tierCounts, filteredCount: tierCounts.D });
  throwIfAborted(signal);

  const deduped = dedupeSourcesByUrl(filtered);
  const formatted = formatEvidenceForPrompt(deduped);
  return {
    ...formatted,
    displaySources: buildDisplaySources(results, formatted.flatSources),
  };
}

async function runGeneratePhase(
  skill: Skill,
  topic: string,
  subQuestions: SubQuestion[],
  sourcesText: string,
  provider: LLMProvider | undefined,
  signal: AbortSignal,
  send: (event: SSEEvent) => void,
  partialReport = '',
): Promise<string> {
  send({
    type: 'status',
    message: partialReport.trim() ? '从断点继续生成报告...' : '生成报告中...',
  });

  const systemPrompt = buildReportPrompt(skill, topic, subQuestions, sourcesText);
  const messages: LLMMessage[] = partialReport.trim()
    ? [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `请对【${topic}】生成${skill.name}报告。` },
        { role: 'assistant', content: partialReport },
        {
          role: 'user',
          content:
            '请从断点继续完成报告剩余章节，不要重复已有内容，保持 Markdown 结构与 citation 规则。',
        },
      ]
    : [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `请对【${topic}】生成${skill.name}报告。` },
      ];

  let fullReport = partialReport;
  for await (const chunk of streamLLM(messages, provider, signal)) {
    fullReport += chunk;
    send({ type: 'delta', text: chunk });
  }
  send({ type: 'report-done' });
  return fullReport;
}

async function runVerifyPhase(
  fullReport: string,
  promptSources: FlatSource[],
  evidenceChunks: EvidenceChunk[],
  send: (event: SSEEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  throwIfAborted(signal);
  send({ type: 'status', message: 'citation 完整性检查 + 抽样核查...' });
  try {
    const integrity = checkCitationIntegrity(fullReport, promptSources, evidenceChunks);
    const sampled = await sampleVerifyReport(fullReport, promptSources, evidenceChunks);
    const sanity = checkFinancialSanity(fullReport);
    const verification = mergeVerificationResults(integrity, sampled, sanity);
    send({ type: 'verification', result: verification, mode: 'quick' });
  } catch (err) {
    if (isAbortError(err)) throw err;
    const msg = err instanceof Error ? err.message : '核查异常';
    send({
      type: 'verification',
      result: {
        totalChecked: 0,
        issuesFound: 0,
        issues: [],
        summary: `轻量核查未完成：${msg}`,
        mode: 'quick',
      },
      mode: 'quick',
    });
  }
}

async function runFrameworkPhase(
  skill: Skill,
  fullReport: string,
  send: (event: SSEEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  if (skill.id !== 'company-research') return;
  throwIfAborted(signal);
  send({ type: 'status', message: '生成决策参考框架...' });
  try {
    const section = await appendDecisionFrameworkSection(fullReport);
    if (section) send({ type: 'delta', text: section });
  } catch (err) {
    if (isAbortError(err)) throw err;
    console.warn('[decision-framework] 生成失败:', err);
  }
}

export async function POST(req: Request) {
  const body = (await req.json()) as ChatRequestBody;
  if (!body.question?.trim() && !body.checkpoint) {
    return new Response('Missing question', { status: 400 });
  }

  const signal = req.signal;
  const encoder = new TextEncoder();
  const resumeFrom = body.resumeFrom;
  const checkpoint = body.checkpoint;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: SSEEvent) => {
        if (signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // 客户端已断开
        }
      };

      try {
        throwIfAborted(signal);
        const { skill, topic, subQuestions } = resolveSkill(body);

        if (resumeFrom && checkpoint) {
          send({ type: 'status', message: '继续研究...' });
        } else {
          send({ type: 'status', message: '识别研究意图...' });
        }

        send({
          type: 'classified',
          skillName: checkpoint?.skillName ?? skill.name,
          skillId: checkpoint?.skillId ?? skill.id,
          topic,
          subQuestions,
        });

        let sourcesText = '';
        let promptSources: FlatSource[] = [];
        let evidenceChunks: EvidenceChunk[] = [];
        let fullReport = checkpoint?.partialReport ?? '';

        const runSearch = !resumeFrom || resumeFrom === 'search';
        if (runSearch) {
          const searched = await runSearchPhase(subQuestions, send, signal);
          sourcesText = searched.text;
          promptSources = searched.flatSources;
          evidenceChunks = searched.evidenceChunks;
          send({
            type: 'sources',
            sources: searched.displaySources,
            evidenceChunks,
            sourcesText,
          });
          if (promptSources.length === 0) {
            send({ type: 'error', message: '过滤后没有可用资料（A/B/C 级），无法生成报告' });
            return;
          }
          fullReport = '';
        } else if (checkpoint) {
          ({ sourcesText, promptSources, evidenceChunks } = loadCheckpointSources(checkpoint));
        }

        const runGenerate =
          !resumeFrom || resumeFrom === 'search' || resumeFrom === 'generate';
        if (runGenerate) {
          throwIfAborted(signal);
          const partial = resumeFrom === 'generate' ? fullReport : '';
          fullReport = await runGeneratePhase(
            skill,
            topic,
            subQuestions,
            sourcesText,
            body.provider,
            signal,
            send,
            partial,
          );
        } else if (!fullReport.trim()) {
          send({ type: 'error', message: '断点缺少报告正文，请从生成阶段继续' });
          return;
        }

        const runVerify = !resumeFrom || resumeFrom !== 'framework';
        if (runVerify) {
          await runVerifyPhase(fullReport, promptSources, evidenceChunks, send, signal);
        }

        await runFrameworkPhase(skill, fullReport, send, signal);

        throwIfAborted(signal);
        send({ type: 'done' });
      } catch (err) {
        if (isAbortError(err) || signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Unknown error';
        send({ type: 'error', message: msg });
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {},
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
