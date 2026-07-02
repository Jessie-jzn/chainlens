// 根据 skillId 取 Skill。V1 用户在 UI 上手动选 Skill，所以这里不做 LLM 分类。
// 未来如需自动分类，在这里加一层 LLM 调用。

import type { Skill } from './skills/types';
import { getSkillById, getDefaultSkill } from './skills';

export type Classification = {
  skill: Skill;
  topic: string;
};

export function classify(
  userInput: string,
  skillId?: string,
  customSkills: Skill[] = [],
): Classification {
  const skill = (skillId && getSkillById(skillId, customSkills)) || getDefaultSkill();
  const topic = userInput.trim();
  return { skill, topic };
}