export type ResearchProfileId =
  | 'memory-maker'
  | 'ai-chip-platform'
  | 'foundry'
  | 'equipment-materials'
  | 'eda'
  | 'idm'
  | 'general-company';

export type ResearchProfile = {
  id: ResearchProfileId;
  label: string;
  coreVariables: string[];
  segmentExamples: string[];
  aiProductMetric: string;
  pricingVariable: string;
  operatingDrivers: string[];
  peerSet: string[];
};

export type CompanyIdentity = {
  canonical: string;
  cik?: string;
  aliases: string[];
  urlHints: string[];
};

const PROFILES: Record<ResearchProfileId, ResearchProfile> = {
  'memory-maker': {
    id: 'memory-maker',
    label: '存储原厂',
    coreVariables: ['DRAM/NAND/HBM', 'ASP/合约价', 'wafer产能', 'CapEx', '长协/SCA'],
    segmentExamples: ['CMBU', 'CDBU', 'MCBU', 'AEBU', 'DRAM', 'NAND', 'HBM'],
    aiProductMetric: 'HBM/高带宽内存收入、mix 或管理层对 AI 存储需求的披露',
    pricingVariable: 'DRAM/NAND/HBM ASP、合约价、现货价或价格底线',
    operatingDrivers: ['产能售罄/长协', 'wafer产能与CapEx', '良率与技术节点', '客户认证', '库存周期'],
    peerSet: ['Samsung Memory', 'SK hynix', 'Kioxia'],
  },
  'ai-chip-platform': {
    id: 'ai-chip-platform',
    label: 'AI芯片/平台公司',
    coreVariables: [
      'Data Center收入',
      'GPU/ASIC出货与平台代际',
      '客户CapEx',
      '供应链约束',
      '毛利率',
      '出口限制',
    ],
    segmentExamples: ['Data Center', 'Gaming', 'Client', 'Embedded', 'Automotive', 'Networking'],
    aiProductMetric: 'GPU/AI accelerator/ASIC/networking 平台收入或出货、官方未披露则写未披露',
    pricingVariable: 'GPU/ASIC ASP、平台组合、networking attach rate 或毛利率变化',
    operatingDrivers: ['CSP CapEx', '先进封装/CoWoS', 'HBM供给', 'CUDA/软件生态', '出口限制'],
    peerSet: ['AMD', 'Broadcom', 'Marvell', 'custom ASIC/TPU/Trainium'],
  },
  foundry: {
    id: 'foundry',
    label: '晶圆代工',
    coreVariables: ['制程节点', '产能利用率', '客户结构', 'CapEx', '先进封装'],
    segmentExamples: ['HPC', 'Smartphone', 'IoT', 'Automotive', 'N3', 'N2', 'advanced packaging'],
    aiProductMetric: 'HPC/AI相关晶圆与先进封装需求，官方未披露 AI 拆分则写未披露',
    pricingVariable: '先进制程 ASP、wafer pricing、产能利用率与产品组合',
    operatingDrivers: ['N3/N2爬坡', 'wafer产能', '产能利用率', '先进封装', '客户产品周期'],
    peerSet: ['Samsung Foundry', 'Intel Foundry', 'SMIC', 'UMC'],
  },
  'equipment-materials': {
    id: 'equipment-materials',
    label: '设备/材料',
    coreVariables: ['订单', 'backlog', '晶圆厂CapEx周期', '客户资本开支', '出货/交付节奏'],
    segmentExamples: ['system sales', 'service', 'installed base', 'WFE exposure', 'product line'],
    aiProductMetric: 'AI相关晶圆厂扩产带来的设备/材料订单或 backlog，官方未披露则写未披露',
    pricingVariable: '设备 ASP、订单价格、服务 attach、产品组合与毛利率',
    operatingDrivers: ['bookings/orders', 'backlog', 'WFE周期', '客户CapEx', '交付与验收节奏'],
    peerSet: ['Applied Materials', 'Lam Research', 'KLA', 'ASML', 'Tokyo Electron'],
  },
  eda: {
    id: 'eda',
    label: 'EDA/IP软件',
    coreVariables: ['ARR/订阅收入', 'license续约', 'backlog/RPO', 'EDA工具链', 'IP授权'],
    segmentExamples: ['EDA software', 'Design IP', 'verification', 'emulation', 'systems design'],
    aiProductMetric: 'AI/先进制程/芯片复杂度带来的 EDA 或 IP 需求,官方未披露 AI 拆分则写未披露',
    pricingVariable: '订阅价格、license mix、RPO/backlog 转收入、续约率与毛利率',
    operatingDrivers: ['芯片设计活动', '先进制程复杂度', '客户研发预算', '续约率', 'RPO/backlog'],
    peerSet: ['Synopsys', 'Cadence', 'Siemens EDA', 'Ansys'],
  },
  idm: {
    id: 'idm',
    label: 'IDM/综合半导体',
    coreVariables: ['产品线', '制造产能', '库存周期', '终端需求', 'CapEx/工厂利用率'],
    segmentExamples: ['Client', 'Data Center', 'Foundry', 'Industrial', 'Automotive', 'Analog', 'Embedded'],
    aiProductMetric: 'AI相关处理器/加速器/电源或模拟产品收入,官方未披露则写未披露',
    pricingVariable: '产品 ASP、mix、库存修正、工厂利用率与毛利率',
    operatingDrivers: ['终端需求', '库存周期', '产能利用率', '制造成本', 'CapEx', '产品周期'],
    peerSet: ['Intel', 'Texas Instruments', 'Analog Devices', 'NXP', 'STMicroelectronics'],
  },
  'general-company': {
    id: 'general-company',
    label: '通用公司',
    coreVariables: ['业务结构', '财务质量', '竞争格局', '估值', '风险'],
    segmentExamples: ['公司最新官方披露的 reportable segments 或 product lines'],
    aiProductMetric: '公司最重要的 AI/增长产品收入或管理层披露，未披露则写未披露',
    pricingVariable: '影响未来盈利的最重要产品价格/ASP/mix/毛利率变量',
    operatingDrivers: ['需求', '价格', '成本', '产能', '竞争', '监管'],
    peerSet: ['公司官方披露或资料中可比的直接竞争对手'],
  },
};

const PROFILE_PATTERNS: Array<[ResearchProfileId, RegExp]> = [
  ['memory-maker', /\b(MU|Micron)\b|美光|SK\s*hynix|海力士|三星存储|Samsung\s+Memory/i],
  ['ai-chip-platform', /\b(NVDA|NVIDIA|AMD|AVGO|Broadcom)\b|英伟达|超威|博通/i],
  ['foundry', /\b(TSM|TSMC|SMIC)\b|台积电|中芯国际|晶圆代工/i],
  ['equipment-materials', /\b(ASML|AMAT|Applied Materials|LRCX|Lam Research)\b|泛林|应用材料|半导体设备|光刻机|设备材料/i],
  ['eda', /\b(CDNS|Cadence|SNPS|Synopsys|Siemens EDA)\b|楷登|新思科技|EDA/i],
  ['idm', /\b(INTC|Intel|TXN|Texas Instruments|ADI|Analog Devices|NXPI|NXP|STM|STMicroelectronics)\b|英特尔|德州仪器|IDM/i],
];

const KNOWN_COMPANIES: CompanyIdentity[] = [
  {
    canonical: 'NVIDIA',
    cik: '1045810',
    aliases: ['NVDA', 'NVIDIA', 'NVIDIA Corporation', '英伟达'],
    urlHints: ['nvidia', 'nvda'],
  },
  {
    canonical: 'Micron',
    cik: '723125',
    aliases: ['MU', 'Micron', 'Micron Technology', '美光'],
    urlHints: ['micron', 'mu-'],
  },
  {
    canonical: 'AMD',
    cik: '2488',
    aliases: ['AMD', 'Advanced Micro Devices', '超威'],
    urlHints: ['amd', 'advanced-micro-devices'],
  },
  {
    canonical: 'Broadcom',
    cik: '1730168',
    aliases: ['AVGO', 'Broadcom', '博通'],
    urlHints: ['broadcom', 'avgo'],
  },
  {
    canonical: 'TSMC',
    cik: '1046179',
    aliases: ['TSM', 'TSMC', 'Taiwan Semiconductor', '台积电'],
    urlHints: ['tsmc', 'taiwan-semiconductor'],
  },
  {
    canonical: 'ASML',
    cik: '937966',
    aliases: ['ASML', 'ASML Holding', '阿斯麦'],
    urlHints: ['asml'],
  },
  {
    canonical: 'Cadence',
    cik: '813672',
    aliases: ['CDNS', 'Cadence', 'Cadence Design Systems', '楷登'],
    urlHints: ['cadence', 'cdns'],
  },
  {
    canonical: 'Synopsys',
    cik: '883241',
    aliases: ['SNPS', 'Synopsys', '新思科技'],
    urlHints: ['synopsys', 'snps'],
  },
  {
    canonical: 'Intel',
    cik: '50863',
    aliases: ['INTC', 'Intel', 'Intel Corporation', '英特尔'],
    urlHints: ['intel', 'intc'],
  },
  {
    canonical: 'Texas Instruments',
    cik: '97476',
    aliases: ['TXN', 'Texas Instruments', '德州仪器'],
    urlHints: ['texas-instruments', 'txn'],
  },
];

export function detectResearchProfile(topic: string): ResearchProfile {
  const normalized = topic.trim();
  const match = PROFILE_PATTERNS.find(([, pattern]) => pattern.test(normalized));
  return PROFILES[match?.[0] ?? 'general-company'];
}

export function getResearchProfile(id: ResearchProfileId): ResearchProfile {
  return PROFILES[id];
}

export function detectCompanyIdentity(topic: string): CompanyIdentity | undefined {
  const normalized = topic.trim();
  return KNOWN_COMPANIES.find((company) =>
    company.aliases.some((alias) => {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (/^[A-Z]{1,5}$/.test(alias)) {
        return new RegExp(`(^|[^A-Za-z])${escaped}([^A-Za-z]|$)`, 'i').test(normalized);
      }
      return new RegExp(escaped, 'i').test(normalized);
    }),
  );
}

export function isSourceForAnotherKnownCompany(
  source: { title: string; url: string; content?: string },
  target: CompanyIdentity | undefined,
): boolean {
  if (!target) return false;

  const url = source.url.toLowerCase();
  const title = source.title.toLowerCase();
  const contentHead = (source.content ?? '').slice(0, 300).toLowerCase();

  const cikMatch = /sec\.gov\/archives\/edgar\/data\/0*(\d+)\//i.exec(source.url);
  if (cikMatch) {
    return target.cik ? cikMatch[1] !== target.cik : false;
  }

  for (const company of KNOWN_COMPANIES) {
    if (company.canonical === target.canonical) continue;

    const aliasHit = company.aliases.some((alias) => {
      const lower = alias.toLowerCase();
      if (/^[a-z]{1,5}$/.test(lower)) {
        const tickerPattern = new RegExp(`(^|[^a-z])${lower}([^a-z]|$)`, 'i');
        return tickerPattern.test(title) || tickerPattern.test(url);
      }
      return title.includes(lower);
    });
    const urlHit = company.urlHints.some((hint) => url.includes(hint.toLowerCase()));

    if ((aliasHit || urlHit) && !target.urlHints.some((hint) => url.includes(hint.toLowerCase()))) {
      return true;
    }
  }

  // SEC filing titles sometimes omit the ticker but raw snippets start with the registrant name.
  if (url.includes('sec.gov/archives/edgar/data/')) {
    const targetMentioned = target.aliases.some((alias) =>
      `${title} ${contentHead}`.includes(alias.toLowerCase()),
    );
    return !targetMentioned;
  }

  return false;
}

export function buildProfilePromptRules(topic: string): string {
  const profile = detectResearchProfile(topic);

  return `# Industry Adapter

已识别公司类型:**${profile.label}**。

本报告必须使用 adapter 选择研究变量,不要把某一家公司的 IR 字段硬套给其他公司。
- 官方业务分部:输出公司最新官方披露的 segment / product line / platform。可参考的字段形态:${profile.segmentExamples.join('、')}。如果资料显示公司已更换披露口径,采用最新口径,旧口径只作历史对比。
- AI核心产品指标:${profile.aiProductMetric}。
- 关键价格变量:${profile.pricingVariable}。
- 运营驱动:${profile.operatingDrivers.join('、')}。
- 竞争/估值同业:${profile.peerSet.join('、')}。

硬性禁止:
- 禁止要求所有公司都输出同一组分部,例如固定写 Gaming/Data Center 或固定写 CMBU/CDBU。
- 禁止把只适用于某类型公司的指标写成所有公司的收入项。例如 HBM 对存储原厂可能是收入变量,但对芯片平台/代工/设备公司通常是供应链或需求变量。
- 禁止为了补表格拼接不同期间。近三年财务表只用完整财年、官方 TTM/LTM 或资料明确披露的同一口径期间。
- 禁止把公司级固定数字写死进 prompt。所有财务数字必须来自本次官方 evidence 或后续结构化抽取结果。`;
}
