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
  type OfficialEarningsCheck,
} from '@/lib/planner';
import {
  checkCitationIntegrity,
  sampleVerifyReport,
  mergeVerificationResults,
} from '@/lib/verifier';
import { checkFinancialSanity } from '@/lib/financial-sanity';
import {
  buildFinancialFactLedger,
  formatFinancialFactLedgerForPrompt,
  type FinancialFactLedger,
} from '@/lib/financial-ledger';
import { buildFinancialFactLedgerWithLLM } from '@/lib/financial-extractor';
import { createFactPlaceholderRenderer } from '@/lib/fact-renderer';
import { isNumberDenseChunk } from '@/lib/evidence';
import { appendDecisionFrameworkSection } from '@/lib/decision-framework';
import type { ResearchCheckpoint, ResumePhase } from '@/lib/research-checkpoint';
import type { GradedSource, Tier } from '@/lib/grader';
import type { EvidenceChunk } from '@/lib/evidence';
import type { Skill, SubQuestion } from '@/lib/skills/types';

export const runtime = 'nodejs';
// LLM ledger 抽取（100-200s，随 provider 延迟波动）+ 搜索 + 流式生成，240s 会被挤爆
export const maxDuration = 300;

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
      // 占位符渲染需要与 prompt 中 Fact ID 一致的 ledger，断点续跑时原样带回
      financialLedger: FinancialFactLedger;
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
  autoVerify?: boolean;
  autoFramework?: boolean;
};

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
}

function logPerf(label: string, startedAt: number, extra = ''): void {
  const ms = Math.round(performance.now() - startedAt);
  console.log(`[perf] ${label}: ${ms}ms${extra ? ` ${extra}` : ''}`);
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
  financialLedger: FinancialFactLedger;
} {
  const sourcesText = checkpoint.sourcesText?.trim() ?? '';
  const promptSources = (checkpoint.sources ?? []).filter(
    (s) => s.globalIndex > 0,
  ) as FlatSource[];
  const evidenceChunks = checkpoint.evidenceChunks ?? [];
  if (!sourcesText || promptSources.length === 0) {
    throw new Error('断点资料不完整，请重新开始研究');
  }
  const sourceDates = new Map(promptSources.map((s) => [s.globalIndex, s.dateInfo]));
  // 优先用断点里带回的原始 ledger（占位符 Fact ID 必须与 prompt 表一致）；
  // 旧断点没有 ledger 时用同步正则版兜底（仅影响 sanity 与占位符解析成功率）。
  const financialLedger = checkpoint.financialLedger ?? buildFinancialFactLedger(evidenceChunks, sourceDates);
  return { sourcesText, promptSources, evidenceChunks, financialLedger };
}

async function runSearchPhase(
  topic: string,
  subQuestions: SubQuestion[],
  send: (event: SSEEvent) => void,
  signal: AbortSignal,
) {
  const phaseStartedAt = performance.now();
  send({ type: 'status', message: `搜索 ${subQuestions.length} 个子问题并对资料分级...` });
  const searchStartedAt = performance.now();
  const { results, garbageRemoved, wrongCompanyRemoved, officialEarningsCheck } = await searchAllSubQuestions(
    topic,
    subQuestions,
    (completed, total, latestId) => {
      send({ type: 'search-progress', completed, total, latestId });
    },
    signal,
  );
  logPerf('chat.searchAllSubQuestions', searchStartedAt, `topic=${topic} subQuestions=${subQuestions.length}`);
  if (wrongCompanyRemoved > 0) {
    send({ type: 'status', message: `已过滤 ${wrongCompanyRemoved} 条非目标公司资料` });
  }
  if (garbageRemoved > 0) {
    send({ type: 'status', message: `已过滤 ${garbageRemoved} 条乱码资料` });
  }
  throwIfAborted(signal);

  const tierCounts = countByTier(results);
  const filtered = filterForLLM(results);
  send({ type: 'graded', tierCounts, filteredCount: tierCounts.D });
  throwIfAborted(signal);

  const formatStartedAt = performance.now();
  const deduped = dedupeSourcesByUrl(filtered);
  const formatted = formatEvidenceForPrompt(deduped);
  const sourceDates = new Map(formatted.flatSources.map((s) => [s.globalIndex, s.dateInfo]));
  send({ type: 'status', message: '构建财务事实 ledger（LLM 结构化抽取 + 字面回验）...' });
  const ledger = await buildFinancialFactLedgerWithLLM(formatted.evidenceChunks, sourceDates);
  const ledgerText = formatFinancialFactLedgerForPrompt(ledger);

  // 数字已进 ledger 的密集财报块，在报告 prompt 里压缩成「开头叙述 + 指针」：
  // 数字通过占位符引用，无需再发原始报表行，省报告生成的 token。
  const ledgeredIds = new Set(ledger.facts.map((f) => f.evidenceId));
  const compressibleChunkIds = new Set(
    formatted.evidenceChunks
      .filter((c) => ledgeredIds.has(c.evidenceId) && isNumberDenseChunk(c))
      .map((c) => c.evidenceId),
  );
  const evidenceText =
    compressibleChunkIds.size > 0 ? formatEvidenceForPrompt(deduped, compressibleChunkIds).text : formatted.text;
  const sourcesText = ledgerText ? `${ledgerText}\n\n${evidenceText}` : evidenceText;
  logPerf(
    'chat.formatEvidence',
    formatStartedAt,
    `sources=${formatted.flatSources.length} chunks=${formatted.evidenceChunks.length} compressed=${compressibleChunkIds.size}`,
  );
  logPerf('chat.searchPhaseTotal', phaseStartedAt);
  return {
    ...formatted,
    text: sourcesText,
    displaySources: buildDisplaySources(results, formatted.flatSources),
    officialEarningsCheck,
    financialLedger: ledger,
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
  financialLedger?: FinancialFactLedger,
): Promise<string> {
  const startedAt = performance.now();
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

  // 占位符渲染：{{fact:ID}} 在流上替换为 ledger 数值+citation，客户端和 fullReport 都只见渲染后文本
  const renderer = financialLedger
    ? createFactPlaceholderRenderer(financialLedger)
    : undefined;

  let fullReport = partialReport;
  for await (const chunk of streamLLM(messages, provider, signal)) {
    const rendered = renderer ? renderer.transform(chunk) : chunk;
    if (rendered) {
      fullReport += rendered;
      send({ type: 'delta', text: rendered });
    }
  }
  if (renderer) {
    const tail = renderer.flush();
    if (tail) {
      fullReport += tail;
      send({ type: 'delta', text: tail });
    }
    if (renderer.unresolvedIds().length > 0) {
      console.warn(`[fact-renderer] unresolved fact ids: ${renderer.unresolvedIds().join(', ')}`);
    }
  }
  send({ type: 'report-done' });
  logPerf('chat.generatePhase', startedAt, `chars=${fullReport.length}`);
  return fullReport;
}

async function runVerifyPhase(
  fullReport: string,
  promptSources: FlatSource[],
  evidenceChunks: EvidenceChunk[],
  financialLedger: FinancialFactLedger | undefined,
  send: (event: SSEEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const startedAt = performance.now();
  throwIfAborted(signal);
  send({ type: 'status', message: 'citation 完整性检查 + 抽样核查...' });
  try {
    const integrity = checkCitationIntegrity(fullReport, promptSources, evidenceChunks);
    const sampled = await sampleVerifyReport(fullReport, promptSources, evidenceChunks);
    const sanity = checkFinancialSanity(fullReport, financialLedger);
    const verification = mergeVerificationResults(integrity, sampled, sanity);
    send({ type: 'verification', result: verification, mode: 'quick' });
    logPerf('chat.verifyPhase', startedAt, `checked=${verification.totalChecked}`);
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
  const startedAt = performance.now();
  throwIfAborted(signal);
  send({ type: 'status', message: '生成决策参考框架...' });
  try {
    const section = await appendDecisionFrameworkSection(fullReport);
    if (section) send({ type: 'delta', text: section });
    logPerf('chat.frameworkPhase', startedAt, `appended=${Boolean(section)}`);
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
        const requestStartedAt = performance.now();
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
        let officialEarningsCheck: OfficialEarningsCheck | undefined;
        let financialLedger: FinancialFactLedger | undefined;
        let fullReport = checkpoint?.partialReport ?? '';

        const runSearch = !resumeFrom || resumeFrom === 'search';
        if (runSearch) {
          const searched = await runSearchPhase(topic, subQuestions, send, signal);
          sourcesText = searched.text;
          promptSources = searched.flatSources;
          evidenceChunks = searched.evidenceChunks;
          officialEarningsCheck = searched.officialEarningsCheck;
          financialLedger = searched.financialLedger;
          send({
            type: 'sources',
            sources: searched.displaySources,
            evidenceChunks,
            sourcesText,
            financialLedger: searched.financialLedger,
          });
          if (promptSources.length === 0) {
            send({ type: 'error', message: '过滤后没有可用资料（A/B/C 级），无法生成报告' });
            return;
          }
          if (officialEarningsCheck && !officialEarningsCheck.ready) {
            send({
              type: 'error',
              message: officialEarningsCheck.message ?? 'latest-earnings 缺少官方 IR/SEC 主源，已停止生成',
            });
            return;
          }
          fullReport = '';
        } else if (checkpoint) {
          ({ sourcesText, promptSources, evidenceChunks, financialLedger } = loadCheckpointSources(checkpoint));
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
            financialLedger,
          );
          const ruleSanity = checkFinancialSanity(fullReport, financialLedger);
          if (ruleSanity.issuesFound > 0) {
            send({ type: 'verification', result: ruleSanity, mode: 'quick' });
          }
        } else if (!fullReport.trim()) {
          send({ type: 'error', message: '断点缺少报告正文，请从生成阶段继续' });
          return;
        }

        const runVerify = resumeFrom === 'verify' || body.autoVerify === true;
        if (runVerify) {
          await runVerifyPhase(fullReport, promptSources, evidenceChunks, financialLedger, send, signal);
        }

        const runFramework = resumeFrom === 'framework' || body.autoFramework === true;
        if (runFramework) {
          await runFrameworkPhase(skill, fullReport, send, signal);
        }

        throwIfAborted(signal);
        logPerf('chat.requestTotal', requestStartedAt, `topic=${topic}`);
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
