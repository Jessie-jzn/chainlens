# Chainlens

面向产业链研究的多模型研究助手，包含来源分级、句子级引用和反向核查。

## 能做什么

- 多模型生成研究报告（DeepSeek / 豆包 / 通义 / Claude / Gemini / Kimi / GLM / OpenRouter）
- Web 搜索 + 子问题拆解 + 来源筛选
- 句子级 citation（`[序号·等级]`）渲染
- 反向核查（从资料反查报告事实，输出问题清单）

## 不能做什么（当前版本）

- 不是实时交易/投研终端，不保证分钟级时效
- 不是全自动事实真相机，核查结果仍需人工判断
- 没有账号系统、历史项目管理、权限隔离

## 快速开始

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

打开 [http://localhost:3000](http://localhost:3000)。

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

## LLM 调用点（4 个节点）

1. 报告生成（直接）  
   `src/app/api/chat/route.ts` -> `streamLLM(...)`
2. 来源分级（直接）  
   `src/lib/grader.ts` -> `streamLLM(...)`
3. 反向核查触发（编排节点）  
   `src/app/api/chat/route.ts` -> `verifyReport(...)`
4. 反向核查模型调用（按需）  
   `src/lib/verifier.ts` → 默认 citation 完整性 + 抽样；深度核查走 `/api/verify`  
   固定 `deepseek`（`GRADER_LLM_PROVIDER`），只核查标注句引用的来源，纯 JSON 输出

说明：来源分级（`grader.ts`）固定走 `deepseek`（可用 `GRADER_LLM_PROVIDER` 覆盖），不跟随前端模型选择。

## 来源分级规则在哪里

- 主逻辑：`src/lib/grader.ts`
- 数据流编排：`src/lib/planner.ts`
- 结果展示：`src/app/page.tsx`（A/B/C 参与生成并展示，D 级在参考资料区展示但已过滤）

## 核心架构决策

- 采用 Workflow，而不是 Agent 自主规划：
  - 可预测、可调试、可控成本
  - 每一步有明确输入输出和状态事件
  - 对“研究链路 + 引用 + 核查”这种流程化任务更稳定
- 双层防幻觉：
  - 第一层：来源分级 + D 级过滤
  - 第二层：生成后反向核查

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
