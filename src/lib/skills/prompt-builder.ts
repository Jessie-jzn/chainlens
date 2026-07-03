// 把数据式 Skill 拼成完整 prompt。
// 固定头/尾在这里写死,用户改不了 —— 这是反幻觉机制的保险绳。
// 用户只能改 skill.reportBody（中段）。

import type { Skill, SubQuestion } from './types';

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
   - 涉及占比类表格(如业务收入占比、客户占比、市场份额占比),各项合计必须约等于 100%(允许 ±5% 的四舍五入误差)。如资料本身口径不一致导致合计明显偏离 100%,不要硬凑、也不要删项让合计"看起来对",应改为文字说明"多方口径不一致,暂不列示精确占比表",并分别列出各来源给出的数值及出处。
7. **财务数字与单位(硬性)**:
   - 英文原文换算:**$X billion / X billion = X×10 亿美元**; **$X million / X million = X×100 万美元**。禁止把 million 当 billion,也禁止把小数点位置读错(如 8.5B 写成 85B)。
   - 写入报告前必须四要素齐全:**指标名称**(营收/净利润/EPS/CapEx/毛利率/ASP)、**口径**(GAAP/Non-GAAP、单季/年度/指引/预测)、**单位**、**对应财季或截至日期**。
   - **GAAP 与 Non-GAAP 分列(硬性)**:净利润与 EPS 须分别写 GAAP、Non-GAAP 两行; 禁止把 GAAP EPS 写成 Non-GAAP EPS,或把 C 级转述数字替代 A 级官方披露。
   - 公司 **Business Outlook** 中的 EPS 指引通常为 **Non-GAAP EPS**,须标注口径; 勿将媒体"约 XX 美元"四舍五入到官方区间之外。
   - 禁止把 **EPS、目标价、股价、市值** 误写为 **营收或 CapEx**; 引用时必须与证据块原文的指标名称一致。
   - 存储原厂常识量级(用于自检,超出则写"资料数字存疑,未采用"):AI 周期下头部厂**单季 net sales 约 200–450 亿美元**($20–45B); **单季 CapEx 约 30–90 亿美元**; 年度 CapEx 约 **100–300 亿美元**。不要把 EPS(常见个位数~几十美元)当营收。
   - A 级官方披露优先于 C 级媒体转载; **财务数字若仅有 C 级来源,必须标注"据 XX 报道"且不得与 A 级数字混用**。
8. **机构观点(硬性)**:
   - 引用目标价/评级时,不能只有"某机构给出 X 美元目标价"。若资料中有逻辑,必须补充:**核心假设**(EPS/HBM 占比/ASP/毛利率)、**对应财年/财季**; 若资料未提供假设,写"资料未披露该目标价的模型假设"。
   - **激进外部模型**(如 Aletheia 等极高目标价):必须标注 **「高风险 · 外部机构模型假设,非公司指引」**,并列出资料中的关键假设(如 AI 硬件存储价值占比、远期 FCF 预测等); 不得与 A 级官方 outlook 混为同一口径。
   - C 级媒体转述的卖方观点不得包装成已验证事实; 与 A/B 级一手研报混写时必须分层标注。
9. **行业分析(硬性)**:
   - 竞争格局:若 market-share / dram-pricing 子问题有 B 级及以上资料,**必须列出 DRAM 市场份额及资料日期**; HBM 市占率若仅有单一旧数字,须标注口径/日期并**不得作为核心论点**,应优先写产能售罄、长协、定价与毛利率。
   - AI 存储:若 hbm-ai-storage 子问题有资料,必须覆盖 **HBM 收入占比或管理层表述、产能售罄/长协(SCA)、扩产指引、主要 AI 客户生态(NVIDIA/CSP 等,未披露须标注)** 中资料已提及的项。
   - DRAM 定价:若 dram-pricing 子问题有资料,必须提及 **ASP/合约价/现货价** 中资料已给出的方向或数值。
10. **最新财报(硬性)**:
   - 在 latest-earnings 资料中识别**最高财季 FQ**作为"最新财报"(如截至 2026 年 7 月应以 FQ3-26 为准,而非 FQ2-26)。
   - **Consolidated 数字只认 A 级 highlights/Consolidated/Business Outlook**; 禁止用 C 级截图表格、分部收入、或旧季数字充当公司级 GAAP 净利润/营收。
   - **必写项**:营收、GAAP/Non-GAAP 净利润与 EPS、Non-GAAP 毛利率、经营现金流、调整后自由现金流(若披露)、**净资本开支 net capital expenditures**(若披露)、FQ4 Business Outlook(营收 ±、**GAAP EPS ±**、Non-GAAP EPS ±、毛利率)。
   - FQ4 指引常见格式:**500 亿美元 ± 10 亿**、**GAAP EPS 30.73 美元 ± 1 美元**、**Non-GAAP EPS 31 美元 ± 1 美元**、Non-GAAP 毛利率约 **86%**——勿写「指引缺失」。
   - 若披露 Quarterly Business Unit,**四分部 CMBU/CDBU/MCBU/AEBU 须全写**,AEBU 全称为 Automotive and Embedded Business Unit,禁止「等」。
   - **禁止偷懒**:不得写「未提取到精确数字」「资料中未提供 FQ4 指引」。
11. **业务分部(硬性)**:business 或 latest-earnings 若有四分部数据,第二节/第七节须写齐 **CMBU、CDBU、MCBU、AEBU** 及对应单季收入,不得省略 AEBU。
12. **SCA 长协(硬性)**:hbm-ai-storage 或 latest-earnings 证据若披露战略客户长协,须写出**客户数量、承诺总额、take-or-pay/定金/价格底线**等条款,不得只写"SCA 是核心变量"一句带过。
13. 用中文,结构清晰,专业但不晦涩。`;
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
  const body = renderUserBody(skill.reportBody, topic);
  const footer = buildFixedFooter(subQuestions, sourcesText);

  return `${header}\n\n${body}\n\n${footer}`;
}
