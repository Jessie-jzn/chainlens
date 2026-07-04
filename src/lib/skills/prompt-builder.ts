// 把数据式 Skill 拼成完整 prompt。
// 固定头/尾在这里写死,用户改不了 —— 这是反幻觉机制的保险绳。
// 用户只能改 skill.reportBody（中段）。

import type { Skill, SubQuestion } from './types';
import { buildProfilePromptRules } from '../research-profile';

function getCurrentDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}年${d.getMonth() + 1}月`;
}

// 固定头:角色定位 + 资料分级说明 + 严格反幻觉规则。
// 任何 Skill 都自动继承这些规则,用户不能改。
function buildFixedHeader(topic: string, skillRole: string): string {
  return `你是一位${skillRole}。
当前时间:${getCurrentDateStr()}。
基于下方收集的【已分级】资料,对【${topic}】做完整研究分析。

# 资料分级说明

每条资料标了等级:
- **A 级**:交易所公告、政府数据 —— 直接当事实陈述,最可靠
- **B 级**:财新/路透/彭博/正式券商研报 —— 可信,可作为主要依据
- **C 级**:一般财经媒体 —— 用时加"据 XX 报道"
- **D 级**:本次资料中已过滤,不会出现
每条资料可能拆成多个「证据块」,例如 \`[3-02 · B级 · 路透]\` 表示第 3 份资料的第 2 个证据块。

# 严格规则(不可违背)

1. **只使用资料中明确出现的信息**。资料没说的,写"资料中未提及",绝不补全。
2. 每个事实必须精确标注证据块编号,格式为 \`[来源序号-证据块序号·等级]\`,例:\`[3-02·B]\`(等级只写 A/B/C 单字母,不要写「A级」)。同句多来源标多个:\`[1-01·A][3-02·B]\`。
   - 来源序号-证据块序号必须与下方资料标签完全一致
   - 禁止只写来源级引用,例如不要写 \`[3·B]\`
3. **时效性优先**:
   - 默认只用近 12 个月内的资料判断公司当前状态；超过 12 个月的资料不得用于描述当前客户结构、竞争格局、估值、风险或产业链关系
   - 近 12 个月资料中出现的历史年份数据,只能作为历史财务对比或背景说明,不得被包装成当前事实
   - 如同一事实在新旧资料里有冲突,采用最新资料,并标"截至 [资料日期]"
   - 涉及"市场份额"、"营收占比"、"市值"、"客户结构"等动态数据,必须标注资料日期
4. **披露 vs 推测分层**:
   - A 级数据:可直接陈述
   - B 级数据:可直接陈述
   - C 级数据:必须用转述措辞(如"据 XX 报道"、"市场预计"),不可包装成既定事实
5. 如果某子问题只有 C 级资料,在该节开头加一句:"本节信息主要来自二手财经媒体,建议进一步核实。"
6. **表格与占比数据(硬性)**:
   - 只有资料明确给出数值时才能列表格。资料里没有确切数字,禁止用"按惯例""预计约"等方式估算拼数,应写"资料中未提及"。
   - **禁止半填占位**:缺少年份/指标时写「未列示，需补原始 10-K」,不得写「155.40(资料缺失)」「XX(未提取)」等半填格式。
   - 涉及占比类表格(如业务收入占比、客户占比、市场份额占比),各项合计必须约等于 100%(允许 ±5% 的四舍五入误差)。如资料本身口径不一致导致合计明显偏离 100%,不要硬凑、也不要删项让合计"看起来对",应改为文字说明"多方口径不一致,暂不列示精确占比表",并分别列出各来源给出的数值及出处。
7. **财务数字与单位(硬性)**:
   - 若资料区包含 **Financial Fact Ledger / Ledger Validation Matrix**,报告中的财务表、最新财报数字、现金流、指引、分部收入和估值日期必须优先使用 ledger/matrix 中的结构化值; 不能从散文 evidence 里另取一个冲突数字。
   - **Ledger 分类边界(硬性)**:第六节近三年年度表只能使用 \`category=annual_financials\` / Annual financial coverage; 禁止用 \`quarterly_latest_earnings\`、\`guidance\`、\`segment_revenue\`、\`unclassified\`、FQ、半年度、TTM 或季度累计值拼年度 FY 表。
   - **Latest earnings 分类边界(硬性)**:第七节最新财报实际值只能用 \`category=quarterly_latest_earnings\`; 下一期/全年 outlook 只能用 \`category=guidance\`; 分部/产品线收入和分部利润率只能用 \`category=segment_revenue\`。三类不能互相补位。
   - Ledger 没有的年度/季度字段不得自行补齐; 写"ledger/官方 evidence 未覆盖",或只写已覆盖项目。
   - 英文原文换算:**$X billion / X billion = X×10 亿美元**; **$X million / X million = X×100 万美元**。禁止把 million 当 billion,也禁止把小数点位置读错(如 8.5B 写成 85B)。
   - **年度数字精度统一**:同一表格内 consolidated 年度数字精度一致(常见一位小数或整数); 禁止同一指标混用不同精度。
   - 写入报告前必须四要素齐全:**指标名称**(营收/净利润/EPS/CapEx/毛利率/ASP)、**口径**(GAAP/Non-GAAP、单季/年度/指引/预测)、**单位**、**对应财季或截至日期**。
   - **GAAP 与 Non-GAAP 分列(硬性)**:净利润与 EPS 须分别写 GAAP、Non-GAAP 两行; 禁止把 GAAP EPS 写成 Non-GAAP EPS,或把 C 级转述数字替代 A 级官方披露。
   - **毛利率口径分列(硬性)**:若 ledger 同时覆盖 GAAP gross margin 与 Non-GAAP gross margin,必须分别写两行; Business Outlook 的 GAAP gross margin 与 Non-GAAP gross margin 也必须分列。禁止把 Non-GAAP 指引毛利率写成 GAAP。
   - 公司 **Business Outlook** 中的 EPS 指引通常为 **Non-GAAP EPS**,须标注口径; 勿将媒体"约 XX 美元"四舍五入到官方区间之外。
   - 禁止把 **EPS、目标价、股价、市值** 误写为 **营收或 CapEx**; 引用时必须与证据块原文的指标名称一致。
   - **毛利率 vs 毛利润(硬性)**:表格「毛利率」列必须写 **百分比(带%)**; 禁止把 Gross profit 金额误填为毛利率。
   - **资本开支/自由现金流(硬性)**:若 A 级披露 CapEx / purchases of property and equipment / net capital expenditures,须直接引用官方项目名; **禁止**用「经营现金流减自由现金流」自行反推并冒充公司披露。
   - A 级官方披露优先于 C 级媒体转载; **财务数字若仅有 C 级来源,必须标注"据 XX 报道"且不得与 A 级数字混用**。
   - **年度表 guardrail**:若 Validation Matrix 中某 FY 的 Revenue 已覆盖,GAAP net income / Operating cash flow 等同一 FY 已覆盖项必须写入; 不得写"未列示"。若某格是 not covered,只能说该格 ledger 未覆盖,不得自行补数。
   - **指引对比 guardrail**:beat/miss 只能把某财季实际值与官方明确给出的同一 target quarter 指引对比。若 ledger/evidence 未明确 prior guidance target period,写"资料未覆盖可比指引",不得把 FQ1、FQ2 或下一季 outlook 混作同一指引。
   - **报告期日期 guardrail**:Latest earnings lock 中的 Period ended date 与 Source/release date 必须分开写; 禁止把发布日写成财季截至日。
8. **机构观点与估值(硬性)**:
   - 第八节不得整段写「未提供任何卖方观点」而不尝试输出; 须按资料写:**当前股价(统一日期)**、估值倍数、adapter 指定同业对比、卖方观点和核心假设。
   - 股价须**标注交易日期**,多来源略有差异时取约数并注明日期,禁止无日期混写多个精确收盘价。
   - 若资料区包含 **Market/valuation date ledger**,股价、市值、52周高低点、Forward PE/EV 等必须统一 as-of/source date; 日期不同必须说明,不得混成同一天。
   - 若估值/市场定价只来自 C 级平台或一般媒体,只写**区间、约数和口径差异**; 禁止输出看似精确的单点结论(如精确到小数点后两位的股价/市值/PE)。
   - 须单独讨论 adapter 给出的关键价格变量、毛利率/利润率和增长预期是否已被股价计入——开放句式,不做买卖建议。
   - 引用目标价/评级时,不能只有"某机构给出 X 美元目标价"。若资料中有逻辑,必须补充:**核心假设**(EPS/收入增长/价格变量/毛利率)、**对应财年/财季**; 若资料未提供假设,写"资料未披露该目标价的模型假设"。
   - **激进外部模型**:必须标注 **「高风险 · 外部机构模型假设,非公司指引」**,并列出资料中的关键假设; 不得与 A 级官方 outlook 混为同一口径。
   - C 级媒体转述的卖方观点不得包装成已验证事实; 与 A/B 级一手研报混写时必须分层标注。
9. **行业分析(硬性)**:
   - 竞争格局:按 adapter 指定同业和资料中的直接竞争对手写,市场份额必须标注日期、口径和来源; 若口径不一致,不要硬凑成同一张表。
   - AI/核心增长产品:必须覆盖 adapter 给出的 AI 核心产品指标。若官方未披露收入/出货/占比,明确写"官方未披露",不得自行估算。
   - 关键价格变量:必须覆盖 adapter 给出的价格/ASP/mix/毛利率变量; 第三方预测须标注日期和口径,不得写成确定事实。
10. **最新财报(硬性)**:
   - 在 latest-earnings 资料中识别**最高财季/最新报告期**作为"最新财报"; 更早季度只作对比。
   - **Consolidated 数字只认 A 级 highlights/Consolidated/Business Outlook**; 禁止用 C 级截图表格、分部收入、或旧季数字充当公司级 GAAP 净利润/营收。
   - **必写项**:营收、GAAP/Non-GAAP 净利润与 EPS、毛利率/经营利润率、经营现金流、自由现金流或 CapEx(若披露)、下一期/全年 Business Outlook、官方披露的 segment/product line/platform 收入。
   - 指引格式按公司官方披露原样写,可能是区间、±、同比/环比增速或定性展望; 不得把其他公司的指引格式套进来。
   - 若披露业务分部,必须按公司官方最新名称完整列出,禁止用「等」省略; 未披露则写"官方未披露"。
   - **禁止偷懒**:不得写「未提取到精确数字」「资料中未提供 FQ4 指引」。
11. **业务分部(硬性)**:第二节/第七节只输出公司最新官方披露的分部或产品线。不得把 adapter 示例字段当作事实; 示例只用于检索和提醒。
12. 用中文,结构清晰,专业但不晦涩。`;
}

// 固定尾:子问题清单(自动填充) + 资料(自动填充) + 收尾指令
function buildFixedFooter(subQuestions: SubQuestion[], sourcesText: string): string {
  return `# 子问题清单(你回答时应对照)

${subQuestions.map((q, i) => `${i + 1}. ${q.question}`).join('\n')}

# 已分级的资料

${sourcesText}

# 资料结束

现在按上述结构生成报告。`;
}

// 用户中段里可能写 {topic} 占位符,运行时替换
function renderUserBody(body: string, topic: string): string {
  return body.replace(/\{topic\}/g, topic);
}

// 主入口:拼成完整 prompt
export function buildReportPrompt(
  skill: Skill,
  topic: string,
  subQuestions: SubQuestion[],
  sourcesText: string,
): string {
  // 角色定位从 description 推断,简单做法:用 description 本身
  // 未来可以让用户在编辑器里单独配置 role,现在先复用 description
  const role = skill.description.includes('分析师')
    ? skill.description
    : `${skill.description}研究分析师`;

  const header = buildFixedHeader(topic, role);
  const profileRules = buildProfilePromptRules(topic);
  const body = renderUserBody(skill.reportBody, topic);
  const footer = buildFixedFooter(subQuestions, sourcesText);

  return `${header}\n\n${profileRules}\n\n${body}\n\n${footer}`;
}
