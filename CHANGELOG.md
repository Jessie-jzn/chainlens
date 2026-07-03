# Changelog

本文件记录 Chainlens 的版本变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.0.0/)。

## [0.2.0] - 2026-07-03

### Added

- **断点续跑**：研究流程支持暂停 / 继续，可从 search / generate / verify 任一阶段恢复
- **官方原文切块**（`official-content.ts`）：对 Tavily `include_raw_content` 返回的 SEC 10-K、业绩新闻稿做关键词窗口裁剪，避免只切到文档开头
- **业绩 evidence 覆盖率检测**（`earnings-coverage.ts`）：生成前检查 latest-earnings 是否含 consolidated 关键字段
- **财务量级 sanity check**（`financial-sanity.ts`）：规则校验 Billion/Million 混淆、EPS 误当营收等常见错误
- **决策参考框架**（`decision-framework.ts`）：公司研究报告末尾追加结构化提问清单（不含投资建议）
- **Citation 带 tier 后缀**：支持 `[10-03·A级]` 格式，点击可查看引用详情 popover
- **报告一键复制**（ReportRenderer）
- 各新模块单元测试（planner / official-content / earnings-coverage / financial-sanity / decision-framework）

### Changed

- 重构 `chat/route.ts`：search → generate → verify → framework 四阶段流水线，接入 `AbortSignal`
- `planner.ts`：URL 去重、官方源优先、财季识别与过滤、业绩源排序/补搜、资料新鲜度评分、按 section 预算裁剪 evidence
- `evidence.ts`：总量上限 95、按 A/B/C tier 优先级裁剪、官方/业绩专用切块策略
- `verifier.ts`：合并 financial-sanity 结果，优化抽样核查 claim 选取与去重
- 默认 DeepSeek 模型改为 `deepseek-v4-pro`
- `next.config.mjs`：显式设置 `turbopack.root`，修复中文项目路径下 workspace 误判

## [0.1.0] - 初始版本

### Added

- 多模型研究报告生成（DeepSeek / 豆包 / 通义 / Claude / Gemini / Kimi / GLM / OpenRouter）
- Web 搜索 + 子问题拆解 + 来源 A/B/C/D 分级
- Chunk 级 citation（`[序号·等级]`）渲染与反向核查
- 产业链 / 公司研究 Skill 框架

[0.2.0]: https://github.com/Jessie-jzn/chainlens/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Jessie-jzn/chainlens/releases/tag/v0.1.0
