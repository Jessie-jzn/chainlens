import { completeLLM, resolveGraderProvider, type LLMMessage } from './llm';

const DECISION_FRAMEWORK_PROMPT = `
你正在为一份公司研究报告生成"投资决策框架"板块。这不是投资建议，
是帮助读者理清"自己该关注哪些变量"的结构化提问清单。

严格禁止：
- 任何形式的"建议买入/卖出/持有/加仓/减仓"表述，包括委婉说法
  （如"可以考虑逢低布局""估值已充分反映利好"这类暗示性判断）
- 给出目标价、预期涨跌幅、"合理"或"高估/低估"的结论性定性判断
- 预测股价未来走势

必须做到：
- 只基于本报告前文已核实的资料（带 citation 的内容）生成问题，
  不允许引入报告正文之外的新事实或新数据
- 每个问题必须是"读者需要自己回答的开放问题"，不能是"报告已经替读者
  回答好的封闭判断"
- 用词保持中性：用"是否""多大程度上""相对于……处于什么位置"这类句式，
  避免"应该""建议""值得"这类价值判断词

生成三类问题，每类 2-3 条，每条附一句"为什么这个问题重要"的说明，
说明必须引用报告正文中已有的具体事实（用 citation 标记），不能凭空展开：

1. 如果读者已持有该股票，应该关注什么
2. 如果读者考虑新建仓，应该关注什么
3. 不管持有与否都该留意的风险信号

最后加一句固定免责声明（不要改写这句话）：
"以上问题仅用于帮助你梳理决策所需的信息，不构成投资建议。是否交易、
何时交易、交易多少，请结合你自己的风险承受能力独立判断，或咨询持牌
投资顾问。"

报告正文：
{reportContent}

只输出 Markdown 格式的决策框架板块内容，不要额外解释。
`.trim();

export const ADVICE_LEAKAGE_PATTERNS = [
  /建议(买入|卖出|持有|加仓|减仓|逢低|布局)/,
  /(值得|不值得)(买入|投资|持有)/,
  /目标价\s*[\d,]+/,
  /(被|已)(严重)?(高估|低估)/,
  /现在(是|不是)(买入|卖出)的?(好)?时机/,
];

export function containsAdviceLeakage(text: string): boolean {
  return ADVICE_LEAKAGE_PATTERNS.some((p) => p.test(text));
}

export async function generateDecisionFramework(reportContent: string): Promise<string> {
  const prompt = DECISION_FRAMEWORK_PROMPT.replace('{reportContent}', reportContent);
  const messages: LLMMessage[] = [{ role: 'user', content: prompt }];
  return completeLLM(messages, resolveGraderProvider(), { temperature: 0.2 });
}

/** 核查通过后追加到报告末尾；泄漏检测失败则返回 null（不展示该板块） */
export async function appendDecisionFrameworkSection(
  reportContent: string,
  maxAttempts = 2,
): Promise<string | null> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const framework = await generateDecisionFramework(reportContent);
    if (!containsAdviceLeakage(framework)) {
      return `\n\n---\n\n${framework.trim()}`;
    }
    console.warn(
      `[decision-framework] 检测到建议性表述泄漏（第 ${attempt}/${maxAttempts} 次），${
        attempt < maxAttempts ? '重试' : '丢弃该板块'
      }`,
    );
  }
  return null;
}
