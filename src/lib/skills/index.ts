// Skill 注册中心。新增 Skill 时只改这一个文件。

import type { Skill } from './types';
import {
  industryChainSkill,
  companyResearchSkill,
  bottleneckResearchSkill,
} from './builtins';

// 内置 Skill。只读,用户改不了 —— 想改要先 fork
export const BUILTIN_SKILLS: Skill[] = [
  industryChainSkill,
  companyResearchSkill,
  bottleneckResearchSkill,
];

// 同时考虑内置和自定义,按 id 查找
export function getSkillById(id: string, customSkills: Skill[] = []): Skill | undefined {
  return BUILTIN_SKILLS.find((s) => s.id === id) || customSkills.find((s) => s.id === id);
}

export function getDefaultSkill(): Skill {
  return industryChainSkill;
}

// 暴露所有可用 Skill(供 UI 列表显示)
export function getAllSkills(customSkills: Skill[] = []): Skill[] {
  return [...BUILTIN_SKILLS, ...customSkills];
}
