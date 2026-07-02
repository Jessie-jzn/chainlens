import type { Skill, SubQuestionTemplate } from './types';

const STORAGE_KEY = 'chainlens:custom-skills';

export function loadCustomSkills(): Skill[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // 简单校验:只保留 source = 'custom' 的
    return parsed.filter((s: Skill) => s && s.id && s.source === 'custom');
  } catch {
    return [];
  }
}

export function saveCustomSkills(skills: Skill[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(skills));
}

// 基于现有 Skill 创建副本
export function forkSkill(source: Skill): Skill {
  const newId = `custom-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)}`;
  // 子问题 id 加后缀避免和原 Skill 冲突(虽然在不同 Skill 里 id 重复其实没事)
  const subQuestions: SubQuestionTemplate[] = source.subQuestions.map((sq) => ({ ...sq }));
  return {
    id: newId,
    name: `${source.name}(副本)`,
    description: source.description,
    source: 'custom',
    subQuestions,
    reportBody: source.reportBody,
  };
}

export function upsertCustomSkill(skill: Skill): Skill[] {
  const all = loadCustomSkills();
  const idx = all.findIndex((s) => s.id === skill.id);
  if (idx >= 0) {
    all[idx] = skill;
  } else {
    all.push(skill);
  }
  saveCustomSkills(all);
  return all;
}

export function deleteCustomSkill(id: string): Skill[] {
  const all = loadCustomSkills().filter((s) => s.id !== id);
  saveCustomSkills(all);
  return all;
}
