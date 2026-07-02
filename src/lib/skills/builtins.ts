// 内置 Skill 模块聚合，避免 index.ts 直接解析多个 sibling 模块时偶发 IDE 报错。
export { industryChainSkill } from './industry-chain';
export { companyResearchSkill } from './company-research';
export { bottleneckResearchSkill } from './bottleneck-research';
