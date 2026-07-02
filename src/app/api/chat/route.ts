import { streamLLM, type LLMMessage, type LLMProvider } from '@/lib/llm';
import { classify } from '@/lib/classifier';
import { renderAllSubQuestions } from '@/lib/skills/types';
import { buildReportPrompt } from '@/lib/skills/prompt-builder';
import {
  searchAllSubQuestions,
  filterForLLM,
  formatEvidenceForPrompt,
  buildDisplaySources,
  countByTier,
} from '@/lib/planner';
import {
  checkCitationIntegrity,
  sampleVerifyReport,
  mergeVerificationResults,
  type VerificationResult,
} from '@/lib/verifier';
import type { GradedSource, Tier } from '@/lib/grader';
import type { EvidenceChunk } from '@/lib/evidence';
import type { Skill, SubQuestion } from '@/lib/skills/types';

export const runtime = 'nodejs';
export const maxDuration = 240; // 加了核查步骤，再宽点

type SSEEvent =
  | { type: 'status'; message: string }
  | { type: 'classified'; skillName: string; topic: string; subQuestions: SubQuestion[] }
  | { type: 'search-progress'; completed: number; total: number; latestId: string }
  | { type: 'graded'; tierCounts: Record<Tier, number>; filteredCount: number }
  | {
      type: 'sources';
      sources: Array<GradedSource & { globalIndex: number; subQuestionId: string }>;
      evidenceChunks: EvidenceChunk[];
    }
  | { type: 'delta'; text: string }
  | { type: 'report-done' }
  | { type: 'verification'; result: VerificationResult; mode: 'quick' }
  | { type: 'error'; message: string }
  | { type: 'done' };

export async function POST(req: Request) {
  const { question, skillId, provider, customSkills } = (await req.json()) as {
    question: string;
    skillId?: string;
    provider?: LLMProvider;
    customSkills?: Skill[];
  };
  if (!question?.trim()) return new Response('Missing question', { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: SSEEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      try {
        // 1. 分类 + 拆子问题
        send({ type: 'status', message: '识别研究意图...' });
        const { skill, topic } = classify(question, skillId, customSkills ?? []);
        const subQuestions = renderAllSubQuestions(skill, topic);

        send({
          type: 'classified',
          skillName: skill.name,
          topic,
          subQuestions,
        });

        // 2. 并行搜索 + 自动分级（在 planner 内部）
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

        // 3. 过滤 D 级
        const tierCounts = countByTier(results);
        const filtered = filterForLLM(results);
        const filteredCount = tierCounts.D;
        send({ type: 'graded', tierCounts, filteredCount });

        // 4. 格式化资料：prompt 只用 A/B/C，且先切成 evidence chunk 再入 prompt；前端展示含 D 级
        const {
          text: sourcesText,
          flatSources: promptSources,
          evidenceChunks,
        } = formatEvidenceForPrompt(filtered);
        const displaySources = buildDisplaySources(results, promptSources);
        send({ type: 'sources', sources: displaySources, evidenceChunks });

        if (promptSources.length === 0) {
          send({ type: 'error', message: '过滤后没有可用资料（A/B/C 级），无法生成报告' });
          return;
        }

        send({
          type: 'status',
          message: `已收集 ${promptSources.length} 条资料，生成报告中...`,
        });

        // 5. LLM 生成报告（流式）
        const systemPrompt = buildReportPrompt(skill, topic, subQuestions, sourcesText);
        const messages: LLMMessage[] = [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `请对【${topic}】进行产业链分析。` },
        ];

        // 同时收集完整报告文本用于后续核查
        let fullReport = '';
        for await (const chunk of streamLLM(messages, provider)) {
          fullReport += chunk;
          send({ type: 'delta', text: chunk });
        }
        send({ type: 'report-done' });

        // 6. 默认轻量核查：citation 完整性 + 抽样 LLM（不跑全量）
        send({ type: 'status', message: 'citation 完整性检查 + 抽样核查...' });
        try {
          const integrity = checkCitationIntegrity(fullReport, promptSources, evidenceChunks);
          const sampled = await sampleVerifyReport(fullReport, promptSources, evidenceChunks);
          const verification = mergeVerificationResults(integrity, sampled);
          send({ type: 'verification', result: verification, mode: 'quick' });
        } catch (err) {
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

        send({ type: 'done' });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        send({ type: 'error', message: msg });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
