# Chainlens

**v0.2.0** — 面向产业链与公司研究的多模型研究助手，包含来源分级、证据切块、句子级引用、反向核查与断点续跑。

## 能做什么

- 多模型生成研究报告（DeepSeek / 豆包 / 通义 / Claude / Gemini / Kimi / GLM / OpenRouter）
- Web 搜索 + 子问题拆解 + 来源 A/B/C/D 分级筛选
- **官方原文优先检索**：对 SEC 10-K、业绩新闻稿抓取全文并按关键词窗口裁剪，避免只读到封面摘要
- **业绩 evidence 覆盖率检测**：生成前确认 latest-earnings 是否含营收、EPS、outlook 等关键字段
- Chunk 级 citation（`[序号-块号·等级]`，如 `[10-03·A级]`），点击可查看引用 popover
- **反向核查**：citation 完整性 + 抽样 LLM 核查 + 财务量级 sanity check（B/M 混淆、EPS 误读等）
- **公司研究报告决策参考框架**：报告末尾追加结构化提问清单（不含买入/卖出建议）
- **暂停 / 继续研究**：支持从 search / generate / verify 阶段断点续跑
- 报告一键复制

## 不能做什么（当前版本）

- 不是实时交易/投研终端，不保证分钟级时效
- 不是全自动事实真相机，核查结果仍需人工判断
- 决策参考框架仅帮助梳理信息，**不构成投资建议**
- 没有账号系统、历史项目管理、权限隔离
- 断点数据保存在浏览器内存，刷新页面后需重新开始

## 快速开始

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

打开 [http://localhost:3000](http://localhost:3000)。

> 若项目路径含中文目录（如 `AI项目/chainlens`），已在 `next.config.mjs` 中显式设置 `turbopack.root`，避免 Turbopack 误判 workspace。

## 环境变量

参考 `.env.example`。最少需要：

- `DEEPSEEK_API_KEY`
- `TAVILY_API_KEY`

若使用其他模型，还需要对应 Key：

- 豆包：`ARK_API_KEY` + `DOUBAO_ENDPOINT_ID`
- 通义：`TONGYI_API_KEY`
- Claude：`ANTHROPIC_API_KEY`
- OpenAI：`OPENAI_API_KEY`
- Gemini：`GEMINI_API_KEY`
- Kimi：`KIMI_API_KEY`
- 智谱 GLM：`ZHIPU_API_KEY`
- OpenRouter：`OPENROUTER_API_KEY`

默认模型可通过环境变量覆盖：

- `DEEPSEEK_MODEL`，默认 `deepseek-v4-pro`
- `TONGYI_MODEL`，默认 `qwen-plus`
- `OPENAI_MODEL`，默认 `gpt-4o-mini`
- `DOUBAO_MODEL`，默认读取 `DOUBAO_ENDPOINT_ID`
- `CLAUDE_MODEL`，默认 `claude-sonnet-4-5`
- `GEMINI_MODEL`，默认 `gemini-3.5-flash`
- `KIMI_MODEL`，默认 `kimi-k2.6`
- `ZHIPU_MODEL`，默认 `glm-5.2`
- `OPENROUTER_MODEL`，默认 `~anthropic/claude-sonnet-latest`

分级 / 核查 LLM 固定走 `deepseek`（可用 `GRADER_LLM_PROVIDER` 覆盖），不跟随前端模型选择。

## 研究流程（v0.2.0）

一次完整研究会经历四个阶段，前端可暂停并在断点处继续：

```
search → generate → verify → framework
  │         │          │          │
  │         │          │          └─ 公司研究 Skill：追加决策参考框架（可选）
  │         │          └─ citation 完整性 + 抽样核查 + 财务 sanity check
  │         └─ 流式生成 Markdown 报告（带 citation）
  └─ 并行搜索子问题 → 分级 → 去重 → 官方原文切块 → 格式化 evidence
```

断点数据结构见 `src/lib/research-checkpoint.ts`；API 通过 `resumeFrom` + `checkpoint` 恢复。

## LLM 调用点

| 节点 | 文件 | 说明 |
|------|------|------|
| 报告生成 | `src/app/api/chat/route.ts` → `streamLLM` | 跟随前端模型选择 |
| 来源分级 | `src/lib/grader.ts` → `streamLLM` | 固定 deepseek |
| 抽样核查 | `src/lib/verifier.ts` → `completeLLM` | 固定 deepseek |
| 决策框架 | `src/lib/decision-framework.ts` → `completeLLM` | 仅 company-research，固定 deepseek |
| 深度核查（按需） | `/api/verify` → `verifyReport` | 用户手动触发 |

财务 sanity check（`financial-sanity.ts`）为纯规则，不调用 LLM。

## 核心模块

| 模块 | 路径 | 作用 |
|------|------|------|
| 流程编排 | `src/lib/planner.ts` | 搜索、分级、去重、财季过滤、evidence 格式化 |
| 官方原文裁剪 | `src/lib/official-content.ts` | SEC / 业绩稿关键词窗口提取 |
| Evidence 切块 | `src/lib/evidence.ts` | 按句切块、tier 优先级裁剪、总量上限 95 |
| 业绩覆盖率 | `src/lib/earnings-coverage.ts` | latest-earnings 关键字段检测 |
| Citation 解析 | `src/lib/citations.ts` | 提取 `[序号-块号·等级]` |
| 反向核查 | `src/lib/verifier.ts` | 完整性 + 抽样 + 合并 sanity 结果 |
| 财务 sanity | `src/lib/financial-sanity.ts` | 量级/单位规则校验 |
| 决策框架 | `src/lib/decision-framework.ts` | 报告末尾结构化提问 |
| 断点 | `src/lib/research-checkpoint.ts` | 暂停/续跑状态 |

## 来源分级规则

- 主逻辑：`src/lib/grader.ts`
- 数据流编排：`src/lib/planner.ts`
- 结果展示：`src/app/page.tsx`（A/B/C 参与生成并展示，D 级在参考资料区展示但已过滤）

## 核心架构决策

- 采用 **Workflow**，而不是 Agent 自主规划：可预测、可调试、可控成本
- **三层防幻觉**：
  1. 来源分级 + D 级过滤 + 官方原文优先
  2. Evidence 切块 + 业绩覆盖率 gate
  3. 生成后反向核查 + 财务 sanity check
- 断点续跑：长报告研究可暂停，避免重复搜索与重复生成

## 版本历史

详见 [CHANGELOG.md](./CHANGELOG.md)。

| 版本 | 日期 | 摘要 |
|------|------|------|
| **0.2.0** | 2026-07-03 | 断点续跑、官方原文切块、财务 sanity、决策框架 |
| 0.1.0 | — | 初始版本：多模型报告、citation、反向核查 |

## 部署（Vercel）

```bash
npx vercel
# 首次会引导绑定项目
npx vercel --prod
```

部署后在 Vercel 项目里配置同样的环境变量并重新部署。

## 故障排查

- `401`：通常是 API Key 错误或未生效，先核对 `.env.local` 对应字段名和前缀
- `403`：通常是账号权限/区域限制问题，先到对应模型控制台确认可调用权限
- 豆包出现思考链文本（如 `<think>`）：确认 `src/lib/llm.ts` 里豆包请求体包含 `thinking: { type: 'disabled' }`
- 页面看不到最新模型选项：先检查访问端口（`3000/3001`），再强刷（`Cmd + Shift + R`），必要时临时关闭浏览器翻译/改写插件
- `couldn't find the Next.js package`（Turbopack）：确认 `next.config.mjs` 中 `turbopack.root` 已指向项目根目录
