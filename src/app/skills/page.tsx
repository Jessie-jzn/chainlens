'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { BUILTIN_SKILLS } from '@/lib/skills';
import {
  loadCustomSkills,
  forkSkill,
  upsertCustomSkill,
  deleteCustomSkill,
} from '@/lib/skills/storage';
import type { Skill, SubQuestionTemplate } from '@/lib/skills/types';
import { exportSkillAsText } from '@/lib/skills/export';
import type { TimeRange } from '@/lib/search';

const TIME_RANGE_OPTIONS: Array<{ value: TimeRange; label: string }> = [
  { value: 'day', label: '近 1 天' },
  { value: 'week', label: '近 1 周' },
  { value: 'month', label: '近 1 月' },
  { value: '3months', label: '近 3 月' },
  { value: '6months', label: '近 6 月' },
  { value: 'year', label: '近 1 年' },
  { value: 'all', label: '不限' },
];

export default function SkillsPage() {
  const [customSkills, setCustomSkills] = useState<Skill[]>([]);
  const [editingSkill, setEditingSkill] = useState<Skill | null>(null);
  const [draft, setDraft] = useState<Skill | null>(null);

  useEffect(() => {
    setCustomSkills(loadCustomSkills());
  }, []);

  const allSkills = useMemo(() => [...BUILTIN_SKILLS, ...customSkills], [customSkills]);

  function handleFork(source: Skill) {
    const newSkill = forkSkill(source);
    const updated = upsertCustomSkill(newSkill);
    setCustomSkills(updated);
    setEditingSkill(newSkill);
    setDraft(structuredClone(newSkill));
  }

  function handleEdit(s: Skill) {
    if (s.source !== 'custom') return;
    setEditingSkill(s);
    setDraft(structuredClone(s));
  }

  function handleDelete(id: string) {
    if (!confirm('确认删除此 Skill?不可恢复。')) return;
    const updated = deleteCustomSkill(id);
    setCustomSkills(updated);
    if (editingSkill?.id === id) {
      setEditingSkill(null);
      setDraft(null);
    }
  }

  function handleSave() {
    if (!draft) return;

    // 简单校验
    if (!draft.name.trim()) {
      alert('Skill 名字不能为空');
      return;
    }
    if (draft.subQuestions.length === 0) {
      alert('至少要有一个子问题');
      return;
    }
    const ids = draft.subQuestions.map((sq) => sq.id);
    const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (dupIds.length > 0) {
      alert(`子问题 ID 重复:${dupIds.join(', ')}`);
      return;
    }
    const invalidId = draft.subQuestions.find((sq) => !/^[a-z0-9-]+$/i.test(sq.id));
    if (invalidId) {
      alert(`子问题 ID "${invalidId.id}" 不合法,只能包含字母、数字、连字符`);
      return;
    }

    const updated = upsertCustomSkill(draft);
    setCustomSkills(updated);
    setEditingSkill(draft); // 切换到保存后的状态
    alert('已保存');
  }

  async function handleCopy(skill: Skill) {
    // 复制纯净的 Skill JSON，不含运行时状态
    const exportable: Skill = {
      id: skill.id,
      name: skill.name,
      description: skill.description,
      source: skill.source,
      subQuestions: skill.subQuestions,
      reportBody: skill.reportBody,
    };
    const json = JSON.stringify(exportable, null, 2);

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(json);
        alert('已复制到剪贴板');
      } else {
        // 兜底：旧浏览器或非 HTTPS 环境
        const textarea = document.createElement('textarea');
        textarea.value = json;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        alert('已复制到剪贴板');
      }
    } catch {
      // 复制失败时，把 JSON 弹出来让用户手动复制
      prompt('复制失败，请手动复制以下内容:', json);
    }
  }

  async function handleCopyText(skill: Skill) {
    const text = exportSkillAsText(skill);

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        alert('已复制为文本,可粘到微信/飞书/Notion');
      } else {
        // 兜底:旧浏览器或非 HTTPS 环境
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        alert('已复制为文本,可粘到微信/飞书/Notion');
      }
    } catch {
      prompt('复制失败,请手动复制以下内容:', text);
    }
  }

  function handleCancel() {
    if (!editingSkill) return;
    if (
      JSON.stringify(draft) !== JSON.stringify(editingSkill) &&
      !confirm('有未保存的修改,确认放弃?')
    ) {
      return;
    }
    setDraft(structuredClone(editingSkill));
  }

  const dirty = useMemo(() => {
    if (!editingSkill || !draft) return false;
    return JSON.stringify(editingSkill) !== JSON.stringify(draft);
  }, [editingSkill, draft]);

  return (
    <main style={{ maxWidth: 1200, margin: '40px auto', padding: '0 20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1 style={{ fontSize: 24, margin: 0 }}>Skill 管理</h1>
        <Link
          href="/"
          style={{ fontSize: 13, color: '#0070f3', textDecoration: 'none' }}
        >
          ← 返回研究页
        </Link>
      </div>
      <p style={{ color: '#666', fontSize: 14, marginBottom: 24 }}>
        内置 Skill 只读。可以基于内置创建副本,在副本里自由编辑子问题和报告结构。<br />
        反幻觉规则(资料分级、citation 标注、时效要求)由系统强制,**不可编辑**。
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 24 }}>
        <div>
          <SectionTitle>Skill 列表</SectionTitle>
          <div style={{ marginTop: 8 }}>
            {allSkills.map((s) => (
              <SkillRow
                key={s.id}
                skill={s}
                isEditing={editingSkill?.id === s.id}
                onClick={() => handleEdit(s)}
                onFork={() => handleFork(s)}
                onDelete={() => handleDelete(s.id)}
                onCopy={() => handleCopy(s)}
                onCopyText={() => handleCopyText(s)}
              />
            ))}
          </div>
        </div>

        <div>
          {!draft ? (
            <EmptyState />
          ) : (
            <Editor
              draft={draft}
              onChange={setDraft}
              dirty={dirty}
              onSave={handleSave}
              onCancel={handleCancel}
            />
          )}
        </div>
      </div>
    </main>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 13, fontWeight: 600, color: '#444', textTransform: 'uppercase', letterSpacing: 0.5 }}>
      {children}
    </div>
  );
}

function SkillRow({
  skill,
  isEditing,
  onClick,
  onFork,
  onDelete,
  onCopy,
  onCopyText,
}: {
  skill: Skill;
  isEditing: boolean;
  onClick: () => void;
  onFork: () => void;
  onDelete: () => void;
  onCopy: () => void;
  onCopyText: () => void;
}) {
  const isBuiltin = skill.source === 'builtin';
  return (
    <div
      style={{
        padding: 12,
        marginBottom: 8,
        background: isEditing ? '#eef6ff' : '#fff',
        border: `1px solid ${isEditing ? '#4285f4' : '#ddd'}`,
        borderRadius: 6,
        cursor: isBuiltin ? 'default' : 'pointer',
      }}
      onClick={isBuiltin ? undefined : onClick}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>
            {skill.name}
            <span
              style={{
                marginLeft: 6,
                fontSize: 10,
                padding: '1px 6px',
                background: isBuiltin ? '#f0f0f0' : '#e6f4ea',
                color: isBuiltin ? '#666' : '#0a7f3f',
                borderRadius: 3,
              }}
            >
              {isBuiltin ? '内置' : '自定义'}
            </span>
          </div>
          <div style={{ fontSize: 12, color: '#888' }}>
            {skill.subQuestions.length} 个子问题
          </div>
        </div>
      </div>
      <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          onClick={(e) => { e.stopPropagation(); onFork(); }}
          style={btnStyle('secondary')}
        >
          创建副本
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onCopyText(); }}
          style={btnStyle('secondary')}
          title="把这个 Skill 复制为可读文本,适合发给朋友"
        >
          复制为文本
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onCopy(); }}
          style={btnStyle('secondary')}
          title="复制完整 JSON 数据(用于备份/未来导入)"
        >
          复制 JSON
        </button>
        {!isBuiltin && (
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            style={btnStyle('danger')}
          >
            删除
          </button>
        )}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div
      style={{
        padding: 40,
        background: '#fafafa',
        border: '1px dashed #ddd',
        borderRadius: 6,
        textAlign: 'center',
        color: '#888',
        fontSize: 14,
      }}
    >
      选择左侧的自定义 Skill 进行编辑,<br />
      或点击「创建副本」基于内置 Skill 新建一个。
    </div>
  );
}

function Editor({
  draft,
  onChange,
  dirty,
  onSave,
  onCancel,
}: {
  draft: Skill;
  onChange: (s: Skill) => void;
  dirty: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  function updateField<K extends keyof Skill>(key: K, value: Skill[K]) {
    onChange({ ...draft, [key]: value });
  }

  function updateSubQ(idx: number, patch: Partial<SubQuestionTemplate>) {
    const next = [...draft.subQuestions];
    next[idx] = { ...next[idx], ...patch };
    onChange({ ...draft, subQuestions: next });
  }

  function addSubQ() {
    const next = [...draft.subQuestions, {
      id: `new-${draft.subQuestions.length + 1}`,
      questionTemplate: '{topic} 的 ...?',
      searchQueryTemplate: '{topic} ...',
      required: true,
      timeRange: 'year' as TimeRange,
    }];
    onChange({ ...draft, subQuestions: next });
  }

  function deleteSubQ(idx: number) {
    if (!confirm('删除这个子问题?')) return;
    const next = draft.subQuestions.filter((_, i) => i !== idx);
    onChange({ ...draft, subQuestions: next });
  }

  function moveSubQ(idx: number, delta: number) {
    const newIdx = idx + delta;
    if (newIdx < 0 || newIdx >= draft.subQuestions.length) return;
    const next = [...draft.subQuestions];
    [next[idx], next[newIdx]] = [next[newIdx], next[idx]];
    onChange({ ...draft, subQuestions: next });
  }

  return (
    <div>
      <SectionTitle>编辑 Skill</SectionTitle>

      <div style={{ marginTop: 8 }}>
        <Field label="名字">
          <input
            type="text"
            value={draft.name}
            onChange={(e) => updateField('name', e.target.value)}
            style={inputStyle}
          />
        </Field>

        <Field label="描述(也作为分析师角色定位,例:'资深产业链研究分析师')">
          <input
            type="text"
            value={draft.description}
            onChange={(e) => updateField('description', e.target.value)}
            style={inputStyle}
          />
        </Field>

        <Field label={`子问题(${draft.subQuestions.length} 个)`}>
          {draft.subQuestions.map((sq, idx) => (
            <div
              key={idx}
              style={{
                padding: 10,
                marginBottom: 8,
                background: '#fafafa',
                border: '1px solid #e0e0e0',
                borderRadius: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <div style={{ fontSize: 11, color: '#888' }}>子问题 #{idx + 1}</div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button onClick={() => moveSubQ(idx, -1)} style={miniBtnStyle} title="上移">↑</button>
                  <button onClick={() => moveSubQ(idx, 1)} style={miniBtnStyle} title="下移">↓</button>
                  <button onClick={() => deleteSubQ(idx)} style={{ ...miniBtnStyle, color: '#b71c1c' }} title="删除">×</button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 6, alignItems: 'center', fontSize: 12 }}>
                <label>ID</label>
                <input
                  type="text"
                  value={sq.id}
                  onChange={(e) => updateSubQ(idx, { id: e.target.value })}
                  placeholder="只能字母数字连字符"
                  style={inputStyle}
                />

                <label>子问题</label>
                <input
                  type="text"
                  value={sq.questionTemplate}
                  onChange={(e) => updateSubQ(idx, { questionTemplate: e.target.value })}
                  placeholder="用 {topic} 作为研究主题占位符"
                  style={inputStyle}
                />

                <label>搜索词</label>
                <input
                  type="text"
                  value={sq.searchQueryTemplate}
                  onChange={(e) => updateSubQ(idx, { searchQueryTemplate: e.target.value })}
                  placeholder="例:{topic} 主营业务 营收占比"
                  style={inputStyle}
                />

                <label>时效</label>
                <select
                  value={sq.timeRange}
                  onChange={(e) => updateSubQ(idx, { timeRange: e.target.value as TimeRange })}
                  style={inputStyle}
                >
                  {TIME_RANGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>

                <label>必需</label>
                <div>
                  <input
                    type="checkbox"
                    checked={sq.required}
                    onChange={(e) => updateSubQ(idx, { required: e.target.checked })}
                  />
                </div>
              </div>
            </div>
          ))}

          <button onClick={addSubQ} style={btnStyle('secondary')}>
            + 添加子问题
          </button>
        </Field>

        <Field
          label="报告中段(用 {topic} 作占位符;反幻觉规则由系统强制,不可编辑)"
        >
          <textarea
            value={draft.reportBody}
            onChange={(e) => updateField('reportBody', e.target.value)}
            style={{ ...inputStyle, minHeight: 280, fontFamily: 'monospace', fontSize: 12 }}
          />
        </Field>
      </div>

      <div
        style={{
          position: 'sticky',
          bottom: 0,
          background: '#fff',
          padding: '12px 0',
          borderTop: '1px solid #eee',
          marginTop: 16,
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 8,
        }}
      >
        {dirty && (
          <span style={{ fontSize: 12, color: '#9a6700', marginRight: 'auto', alignSelf: 'center' }}>
            ⚠️ 有未保存的修改
          </span>
        )}
        <button onClick={onCancel} style={btnStyle('secondary')}>取消修改</button>
        <button onClick={onSave} style={btnStyle('primary')} disabled={!dirty}>保存</button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: '#444', marginBottom: 6 }}>
        {label}
      </div>
      {children}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '6px 8px',
  fontSize: 13,
  border: '1px solid #ddd',
  borderRadius: 4,
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};

const miniBtnStyle: React.CSSProperties = {
  padding: '2px 8px',
  fontSize: 12,
  background: '#fff',
  border: '1px solid #ddd',
  borderRadius: 3,
  cursor: 'pointer',
};

function btnStyle(variant: 'primary' | 'secondary' | 'danger'): React.CSSProperties {
  const base: React.CSSProperties = {
    padding: '6px 12px',
    fontSize: 12,
    border: '1px solid',
    borderRadius: 4,
    cursor: 'pointer',
    fontFamily: 'inherit',
  };
  if (variant === 'primary') {
    return { ...base, background: '#000', color: '#fff', borderColor: '#000' };
  }
  if (variant === 'danger') {
    return { ...base, background: '#fff', color: '#b71c1c', borderColor: '#ea4335' };
  }
  return { ...base, background: '#fff', color: '#444', borderColor: '#ddd' };
}
