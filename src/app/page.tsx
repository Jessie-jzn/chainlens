'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { ReportRenderer } from '@/components/ReportRenderer';
import { ModelSelector, type Provider } from '@/components/ModelSelector';
import { loadCustomSkills } from '@/lib/skills/storage';
import type { Skill as SkillType } from '@/lib/skills/types';
import type { EvidenceChunk } from '@/lib/evidence';
import type { ResearchCheckpoint, ResumePhase } from '@/lib/research-checkpoint';

function SourceDate({
  info,
}: {
  info?: { date: string; source: 'metadata' | 'inferred' | 'unknown' };
}) {
  if (!info || info.source === 'unknown' || !info.date) {
    return (
      <span style={{ marginLeft: 6, fontSize: 11, color: '#aaa' }}>
        📅 日期未知
      </span>
    );
  }

  const parts = info.date.split('-');
  const year = parseInt(parts[0], 10);
  const month = parts[1] ? parseInt(parts[1], 10) : 6;
  const sourceDate = new Date(year, month - 1, 1);
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  const isOld = sourceDate < oneYearAgo;

  return (
    <span
      style={{
        marginLeft: 6,
        fontSize: 11,
        color: isOld ? '#b71c1c' : '#888',
        fontWeight: isOld ? 600 : 400,
      }}
    >
      📅 {info.source === 'inferred' ? '约 ' : ''}
      {info.date}
      {info.source === 'inferred' && '（推断）'}
      {isOld && ' ⚠️'}
    </span>
  );
}

type Tier = 'A' | 'B' | 'C' | 'D';

type SubQuestion = {
  id: string;
  question: string;
  searchQuery: string;
  required: boolean;
};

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
  dateInfo?: {
    date: string;
    source: 'metadata' | 'inferred' | 'unknown';
  };
};

type Severity = 'high' | 'medium' | 'low';

type Issue = {
  claim: string;
  severity: Severity;
  reason: string;
  evidence: string;
  citedSources: number[];
  citedEvidence?: string[];
};

type Verification = {
  totalChecked: number;
  issuesFound: number;
  issues: Issue[];
  summary: string;
  mode?: 'quick' | 'deep';
};

const TIER_COLORS: Record<Tier, { bg: string; border: string; text: string; label: string }> = {
  A: { bg: '#e6f4ea', border: '#34a853', text: '#0a7f3f', label: 'A · 一手权威' },
  B: { bg: '#e8f0fe', border: '#4285f4', text: '#1a56db', label: 'B · 高可信二手' },
  C: { bg: '#fef7e0', border: '#fbbc04', text: '#9a6700', label: 'C · 一般媒体' },
  D: { bg: '#fce8e6', border: '#ea4335', text: '#b71c1c', label: 'D · 已过滤' },
};

const SEVERITY_COLORS: Record<Severity, { bg: string; border: string; text: string; label: string }> = {
  high: { bg: '#fce8e6', border: '#d93025', text: '#b71c1c', label: '🔴 严重' },
  medium: { bg: '#fef7e0', border: '#f9ab00', text: '#9a6700', label: '🟡 中等' },
  low: { bg: '#e8f0fe', border: '#4285f4', text: '#1a56db', label: '🔵 轻微' },
};

export default function Home() {
  const [question, setQuestion] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<Provider>('deepseek');
  const [selectedSkillId, setSelectedSkillId] = useState<string>('industry-chain');
  const [customSkills, setCustomSkills] = useState<SkillType[]>([]);
  const [status, setStatus] = useState('');
  const [skillName, setSkillName] = useState('');
  const [topic, setTopic] = useState('');
  const [subQuestions, setSubQuestions] = useState<SubQuestion[]>([]);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [tierCounts, setTierCounts] = useState<Record<Tier, number> | null>(null);
  const [filteredCount, setFilteredCount] = useState(0);
  const [sources, setSources] = useState<Source[]>([]);
  const [evidenceChunks, setEvidenceChunks] = useState<EvidenceChunk[]>([]);
  const [answer, setAnswer] = useState('');
  const [verification, setVerification] = useState<Verification | null>(null);
  const [deepVerifying, setDeepVerifying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paused, setPaused] = useState(false);
  const researchAbortRef = useRef<AbortController | null>(null);
  const checkpointRef = useRef<ResearchCheckpoint | null>(null);
  const phaseRef = useRef<ResumePhase>('search');
  const sourcesTextRef = useRef('');
  const financialLedgerRef = useRef<ResearchCheckpoint['financialLedger']>(undefined);
  const internalSkillIdRef = useRef('');
  const reportDoneRef = useRef(false);

  function inferPausePhase(): ResumePhase {
    if (reportDoneRef.current) {
      if (verification && internalSkillIdRef.current === 'company-research') {
        return 'framework';
      }
      return 'verify';
    }
    if (sourcesTextRef.current) return 'generate';
    return 'search';
  }

  function handlePauseResearch() {
    if (!loading || !topic) return;

    checkpointRef.current = {
      phase: inferPausePhase(),
      question,
      skillId: internalSkillIdRef.current || selectedSkillId,
      skillName,
      topic,
      subQuestions: subQuestions as ResearchCheckpoint['subQuestions'],
      sourcesText: sourcesTextRef.current || undefined,
      sources: sources.length > 0 ? sources : undefined,
      evidenceChunks: evidenceChunks.length > 0 ? evidenceChunks : undefined,
      partialReport: answer || undefined,
      financialLedger: financialLedgerRef.current,
    };

    researchAbortRef.current?.abort();
    setPaused(true);
    setStatus('⏸ 已暂停，点击「继续研究」从当前阶段接着运行');
  }

  async function consumeResearchStream(body: Record<string, unknown>, resetOnSearchResume = false) {
    researchAbortRef.current?.abort();
    const abortController = new AbortController();
    researchAbortRef.current = abortController;

    if (resetOnSearchResume) {
      setCompletedIds(new Set());
      setTierCounts(null);
      setFilteredCount(0);
      setAnswer('');
      setVerification(null);
      sourcesTextRef.current = '';
      financialLedgerRef.current = undefined;
      reportDoneRef.current = false;
    }

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: abortController.signal,
      });

      if (!res.ok || !res.body) {
        setStatus(`Error: ${res.status}`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith('data: ')) continue;
          try {
            const event = JSON.parse(t.slice(6));
            if (event.type === 'status') setStatus(event.message);
            else if (event.type === 'classified') {
              setSkillName(event.skillName);
              setTopic(event.topic);
              setSubQuestions(event.subQuestions);
              internalSkillIdRef.current = event.skillId ?? selectedSkillId;
              phaseRef.current = 'search';
            } else if (event.type === 'search-progress') {
              setCompletedIds((prev) => new Set(prev).add(event.latestId));
            } else if (event.type === 'graded') {
              setTierCounts(event.tierCounts);
              setFilteredCount(event.filteredCount);
            } else if (event.type === 'sources') {
              setSources(event.sources);
              setEvidenceChunks(event.evidenceChunks ?? []);
              sourcesTextRef.current = event.sourcesText ?? '';
              financialLedgerRef.current = event.financialLedger;
              phaseRef.current = 'generate';
            } else if (event.type === 'delta') {
              setAnswer((p) => p + event.text);
            } else if (event.type === 'report-done') {
              reportDoneRef.current = true;
              phaseRef.current = 'verify';
              setStatus('报告已生成');
            } else if (event.type === 'verification') {
              setVerification({ ...event.result, mode: event.mode ?? event.result.mode });
              if (internalSkillIdRef.current === 'company-research') {
                phaseRef.current = 'framework';
              }
            } else if (event.type === 'error') {
              setStatus(`❌ ${event.message}`);
            } else if (event.type === 'done') {
              setStatus('✅ 完成');
              setPaused(false);
              checkpointRef.current = null;
              phaseRef.current = 'search';
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setPaused(true);
        setStatus('⏸ 已暂停，点击「继续研究」从当前阶段接着运行');
        return;
      }
      const msg = err instanceof Error ? err.message : '请求失败';
      setStatus(`❌ ${msg}`);
    } finally {
      if (researchAbortRef.current === abortController) {
        researchAbortRef.current = null;
      }
      setLoading(false);
    }
  }

  // 客户端启动时从 localStorage 加载自定义 Skill
  useEffect(() => {
    setCustomSkills(loadCustomSkills());
  }, []);

  // Skill 选择器选项 = 内置 Skill + localStorage 中的自定义 Skill
  const skillOptions = useMemo(() => {
    const builtins = [
      { id: 'industry-chain', name: '产业链分析', description: '产业上下游、关键卡点、A股标的、风险' },
      { id: 'company-research', name: '公司研究', description: '业务/客户/财报/估值，单家公司深度' },
      { id: 'bottleneck-research', name: '九步卡点研究', description: '跨市场扫描、产业链卡点、候选池、证据分级' },
    ];
    const customs = customSkills.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
    }));
    return [...builtins, ...customs];
  }, [customSkills]);

  // 防御：若选中 Skill 已不存在（例如被删除），回退默认项
  useEffect(() => {
    const exists = skillOptions.some((s) => s.id === selectedSkillId);
    if (!exists) {
      setSelectedSkillId('industry-chain');
    }
  }, [skillOptions, selectedSkillId]);

  async function handleAsk() {
    if (!question.trim() || loading) return;
    setStatus('');
    setSkillName('');
    setTopic('');
    setSubQuestions([]);
    setCompletedIds(new Set());
    setTierCounts(null);
    setFilteredCount(0);
    setSources([]);
    setEvidenceChunks([]);
    setAnswer('');
    setVerification(null);
    setDeepVerifying(false);
    setPaused(false);
    checkpointRef.current = null;
    sourcesTextRef.current = '';
    financialLedgerRef.current = undefined;
    reportDoneRef.current = false;
    phaseRef.current = 'search';
    setLoading(true);

    await consumeResearchStream({
      question,
      skillId: selectedSkillId,
      provider: selectedProvider,
      customSkills,
    });
  }

  async function handleResumeResearch() {
    const cp = checkpointRef.current;
    if (!cp || loading) return;

    setPaused(false);
    setLoading(true);
    setStatus('继续研究...');

    await consumeResearchStream(
      {
        question: cp.question,
        skillId: cp.skillId,
        provider: selectedProvider,
        customSkills,
        resumeFrom: cp.phase,
        checkpoint: cp,
      },
      cp.phase === 'search',
    );
  }

  async function handleDeepVerify() {
    if (!answer.trim() || deepVerifying) return;
    const promptSources = sources.filter((s) => s.globalIndex > 0);
    if (promptSources.length === 0) return;

    setDeepVerifying(true);
    setStatus('深度核查中（逐条核对标注事实）...');

    try {
      const res = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ report: answer, sources: promptSources, evidenceChunks }),
      });
      const result = (await res.json()) as Verification;
      setVerification({ ...result, mode: 'deep' });
      setStatus(result.issuesFound === 0 ? '✅ 深度核查完成' : '⚠️ 深度核查发现可疑项');
    } catch {
      setStatus('❌ 深度核查请求失败');
    } finally {
      setDeepVerifying(false);
    }
  }

  // 按等级分组来源
  const sourcesByTier: Record<Tier, Source[]> = { A: [], B: [], C: [], D: [] };
  sources.forEach((s) => sourcesByTier[s.tier].push(s));

  return (
    <main style={{ maxWidth: 900, margin: '40px auto', padding: '0 20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h1 style={{ fontSize: 24, margin: 0 }}>Chainlens</h1>
        <a href="/skills" style={{ fontSize: 13, color: '#0070f3', textDecoration: 'none' }}>
          管理 Skill →
        </a>
      </div>
      <p style={{ color: '#666', fontSize: 14 }}>
        报告生成后立即返回；需要时可手动触发深度核查。
      </p>

      <ModelSelector value={selectedProvider} onChange={setSelectedProvider} />

      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 13, color: '#444', marginBottom: 6, fontWeight: 600 }}>
          研究类型
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {skillOptions.map((skill) => {
            const active = selectedSkillId === skill.id;
            return (
              <button
                key={skill.id}
                type="button"
                onClick={() => setSelectedSkillId(skill.id)}
                style={{
                  padding: '8px 14px',
                  fontSize: 13,
                  background: active ? '#000' : '#fff',
                  color: active ? '#fff' : '#444',
                  border: `1px solid ${active ? '#000' : '#ddd'}`,
                  borderRadius: 6,
                  cursor: 'pointer',
                  textAlign: 'left',
                  minWidth: 200,
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 2 }}>{skill.name}</div>
                <div style={{ fontSize: 11, opacity: 0.75, fontWeight: 400 }}>
                  {skill.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <textarea
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder={
          selectedSkillId === 'company-research'
            ? '输入公司名称，例如：宁德时代 / 中芯国际 / 比亚迪'
            : '输入研究主题，例如：HBM / 先进封装 / 储能 / 光刻胶'
        }
        rows={2}
        style={{
          width: '100%',
          padding: 12,
          fontSize: 14,
          border: '1px solid #ddd',
          borderRadius: 6,
          boxSizing: 'border-box',
        }}
      />

      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <button
          onClick={handleAsk}
          disabled={loading || !question.trim()}
          style={{
            padding: '8px 16px',
            fontSize: 14,
            background: loading ? '#999' : '#000',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            cursor: loading || !question.trim() ? 'not-allowed' : 'pointer',
          }}
        >
          {loading ? '研究中...' : '开始研究'}
        </button>
        {loading && (
          <button
            type="button"
            onClick={handlePauseResearch}
            style={{
              padding: '8px 16px',
              fontSize: 14,
              background: '#fff',
              color: '#b71c1c',
              border: '1px solid #ea4335',
              borderRadius: 6,
              cursor: 'pointer',
            }}
          >
            暂停研究
          </button>
        )}
        {paused && !loading && checkpointRef.current && (
          <button
            type="button"
            onClick={handleResumeResearch}
            style={{
              padding: '8px 16px',
              fontSize: 14,
              background: '#0a7f3f',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              cursor: 'pointer',
            }}
          >
            继续研究
          </button>
        )}
      </div>

      {status && (
        <div style={{ marginTop: 16, color: '#666', fontSize: 13 }}>{status}</div>
      )}

      {skillName && (
        <div
          style={{
            marginTop: 16,
            padding: 12,
            background: '#eef6ff',
            border: '1px solid #cfe2ff',
            borderRadius: 6,
            fontSize: 13,
          }}
        >
          <div style={{ marginBottom: 6 }}>
            <strong>Skill</strong>: {skillName} · <strong>主题</strong>: {topic}
          </div>
          <div style={{ color: '#444', marginBottom: 6 }}>子问题清单：</div>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {subQuestions.map((sq) => (
              <li
                key={sq.id}
                style={{
                  marginBottom: 4,
                  color: completedIds.has(sq.id) ? '#0a7f3f' : '#666',
                }}
              >
                {completedIds.has(sq.id) ? '✓' : '○'} {sq.question}
              </li>
            ))}
          </ul>
        </div>
      )}

      {tierCounts && (
        <div style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(['A', 'B', 'C', 'D'] as Tier[]).map((t) => (
            <div
              key={t}
              style={{
                padding: '6px 12px',
                background: TIER_COLORS[t].bg,
                border: `1px solid ${TIER_COLORS[t].border}`,
                borderRadius: 4,
                fontSize: 12,
                color: TIER_COLORS[t].text,
              }}
            >
              {TIER_COLORS[t].label}: {tierCounts[t]} 条
              {t === 'D' && tierCounts[t] > 0 && ' (已过滤)'}
            </div>
          ))}
        </div>
      )}

      {sources.length > 0 && (
        <details style={{ marginTop: 16 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13, color: '#444' }}>
            参考资料 ({sources.length}) — 点击展开
          </summary>
          <div style={{ marginTop: 8 }}>
            {(['A', 'B', 'C', 'D'] as Tier[]).map((tier) =>
              sourcesByTier[tier].length === 0 ? null : (
                <div key={tier} style={{ marginBottom: 12 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: TIER_COLORS[tier].text,
                      marginBottom: 4,
                    }}
                  >
                    {TIER_COLORS[tier].label}（{sourcesByTier[tier].length} 条）
                    {tier === 'D' && ' · 已过滤，未参与生成'}
                  </div>
                  <ol style={{ paddingLeft: 20, fontSize: 12, lineHeight: 1.6, margin: 0 }}>
                    {sourcesByTier[tier].map((s, i) => (
                      <li key={`${tier}-${s.url}-${i}`} style={{ marginBottom: 4 }}>
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#0070f3', textDecoration: 'none' }}
                        >
                          {tier === 'D' ? `[${s.tier}] ${s.title}` : `[${s.globalIndex}·${s.tier}] ${s.title}`}
                        </a>
                        <span style={{ color: '#999', marginLeft: 6 }}>
                          ({s.tierReason})
                        </span>
                        <SourceDate info={s.dateInfo} />
                      </li>
                    ))}
                  </ol>
                </div>
              ),
            )}
          </div>
        </details>
      )}

      {answer && (
        <ReportRenderer
          markdown={answer}
          sources={sources.filter((s) => s.globalIndex > 0)}
          evidenceChunks={evidenceChunks}
        />
      )}

      {verification && subQuestions.length > 0 && (() => {
        // 计算每个子问题最终是否有资料进入报告
        const sourcesPerSub = new Map<string, number>();
        sources.forEach((s) => {
          sourcesPerSub.set(s.subQuestionId, (sourcesPerSub.get(s.subQuestionId) ?? 0) + 1);
        });
        const missed = subQuestions.filter((sq) => (sourcesPerSub.get(sq.id) ?? 0) === 0);
        const hit = subQuestions.length - missed.length;

        if (missed.length === 0) {
          return (
            <div
              style={{
                marginTop: 16,
                padding: 12,
                background: '#e6f4ea',
                border: '1px solid #34a853',
                borderRadius: 6,
                fontSize: 13,
                color: '#0a7f3f',
              }}
            >
              ✅ 全部 {subQuestions.length} 个子问题均搜到有效资料
            </div>
          );
        }

        return (
          <div
            style={{
              marginTop: 16,
              padding: 12,
              background: '#fef7e0',
              border: '1px solid #fbbc04',
              borderRadius: 6,
              fontSize: 13,
            }}
          >
            <div style={{ fontWeight: 600, color: '#9a6700', marginBottom: 6 }}>
              ⚠️ 子问题覆盖度：{hit} / {subQuestions.length}
            </div>
            <div style={{ color: '#555', marginBottom: 6 }}>
              以下子问题未搜到有效资料，相关章节内容可能不充分,建议人工补查：
            </div>
            <ul style={{ margin: 0, paddingLeft: 20, color: '#444' }}>
              {missed.map((sq) => (
                <li key={sq.id} style={{ marginBottom: 4 }}>
                  {sq.question}
                </li>
              ))}
            </ul>
          </div>
        );
      })()}

      {verification && (
        <div
          style={{
            marginTop: 16,
            padding: 16,
            background: verification.issuesFound === 0 ? '#e6f4ea' : '#fef7e0',
            border: `1px solid ${verification.issuesFound === 0 ? '#34a853' : '#fbbc04'}`,
            borderRadius: 6,
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ fontWeight: 600 }}>
              🔍 {verification.mode === 'deep' ? '深度核查结果' : '轻量核查结果'}
            </div>
            {answer && sources.some((s) => s.globalIndex > 0) && (
              <button
                type="button"
                onClick={handleDeepVerify}
                disabled={deepVerifying || loading}
                style={{
                  padding: '4px 10px',
                  fontSize: 12,
                  background: '#fff',
                  border: '1px solid #ddd',
                  borderRadius: 4,
                  cursor: deepVerifying || loading ? 'not-allowed' : 'pointer',
                  opacity: deepVerifying || loading ? 0.6 : 1,
                }}
              >
                {deepVerifying ? '深度核查中...' : verification.mode === 'deep' ? '重新深度核查' : '深度核查'}
              </button>
            )}
          </div>
          <div style={{ marginBottom: 8, color: '#444' }}>
            共核查 <strong>{verification.totalChecked}</strong> 条事实，发现{' '}
            <strong>{verification.issuesFound}</strong> 处可疑。 {verification.summary}
          </div>

          {verification.issues.length > 0 && (
            <div style={{ marginTop: 12 }}>
              {verification.issues.map((issue, i) => {
                const c = SEVERITY_COLORS[issue.severity];
                return (
                  <div
                    key={i}
                    style={{
                      marginBottom: 10,
                      padding: 10,
                      background: c.bg,
                      borderLeft: `4px solid ${c.border}`,
                      borderRadius: 4,
                    }}
                  >
                    <div style={{ fontSize: 11, color: c.text, marginBottom: 4 }}>
                      {c.label}
                      {issue.citedEvidence && issue.citedEvidence.length > 0 ? (
                        <span style={{ marginLeft: 8, color: '#666' }}>
                          报告标注: [{issue.citedEvidence.join('][')}]
                        </span>
                      ) : (
                        issue.citedSources.length > 0 && (
                          <span style={{ marginLeft: 8, color: '#666' }}>
                            报告标注: [{issue.citedSources.join('][')}]
                          </span>
                        )
                      )}
                    </div>
                    <div style={{ fontStyle: 'italic', marginBottom: 6, color: '#222' }}>
                      报告原句: "{issue.claim}"
                    </div>
                    <div style={{ color: '#555', fontSize: 12, marginBottom: 4 }}>
                      ⚠️ {issue.reason}
                    </div>
                    <div
                      style={{
                        color: '#777',
                        fontSize: 11,
                        background: 'rgba(255,255,255,0.6)',
                        padding: 6,
                        borderRadius: 3,
                      }}
                    >
                      资料原文: {issue.evidence}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
