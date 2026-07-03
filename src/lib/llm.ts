// LLM 抽象层。
// DeepSeek / 通义 / OpenAI / Gemini / Kimi / 智谱 / OpenRouter 共用 OpenAI-compatible 协议;
// Claude 用 Anthropic Messages API,单独 adapter。

export type LLMMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type LLMProvider =
  | 'deepseek'
  | 'claude'
  | 'openai'
  | 'tongyi'
  | 'doubao'
  | 'gemini'
  | 'kimi'
  | 'zhipu'
  | 'openrouter';

type ProviderConfig = {
  baseURL: string;
  model: string;
  apiKeyEnv: string;
  protocol: 'openai' | 'anthropic';
};

const PROVIDERS: Record<LLMProvider, ProviderConfig> = {
  deepseek: {
    baseURL: 'https://api.deepseek.com/v1',
    // deepseek-chat/deepseek-reasoner 将于 2026-07-24 停用，统一切到 DeepSeek-V4 旗舰版
    model: process.env.DEEPSEEK_MODEL || 'deepseek-v4-pro',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    protocol: 'openai',
  },
  tongyi: {
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: process.env.TONGYI_MODEL || 'qwen-plus',
    apiKeyEnv: 'TONGYI_API_KEY',
    protocol: 'openai',
  },
  openai: {
    baseURL: 'https://api.openai.com/v1',
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    apiKeyEnv: 'OPENAI_API_KEY',
    protocol: 'openai',
  },
  doubao: {
    baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
    model: process.env.DOUBAO_MODEL || process.env.DOUBAO_ENDPOINT_ID || '',
    apiKeyEnv: 'ARK_API_KEY',
    protocol: 'openai',
  },
  gemini: {
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
    apiKeyEnv: 'GEMINI_API_KEY',
    protocol: 'openai',
  },
  kimi: {
    baseURL: 'https://api.moonshot.cn/v1',
    model: process.env.KIMI_MODEL || 'kimi-k2.6',
    apiKeyEnv: 'KIMI_API_KEY',
    protocol: 'openai',
  },
  zhipu: {
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    model: process.env.ZHIPU_MODEL || 'glm-5.2',
    apiKeyEnv: 'ZHIPU_API_KEY',
    protocol: 'openai',
  },
  openrouter: {
    baseURL: 'https://openrouter.ai/api/v1',
    model: process.env.OPENROUTER_MODEL || '~anthropic/claude-sonnet-latest',
    apiKeyEnv: 'OPENROUTER_API_KEY',
    protocol: 'openai',
  },
  claude: {
    baseURL: 'https://api.anthropic.com/v1',
    model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-5',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
    protocol: 'anthropic',
  },
};

function resolveProvider(p?: LLMProvider): LLMProvider {
  return p || (process.env.LLM_PROVIDER as LLMProvider) || 'deepseek';
}

// 来源分级等辅助节点固定走低成本模型，不跟随前端选择的 provider。
export function resolveGraderProvider(): LLMProvider {
  const env = process.env.GRADER_LLM_PROVIDER as LLMProvider | undefined;
  if (env && env in PROVIDERS) return env;
  return 'deepseek';
}

const PROVIDER_LABELS: Record<LLMProvider, string> = {
  deepseek: 'DeepSeek',
  claude: 'Claude',
  openai: 'OpenAI',
  tongyi: '通义',
  doubao: '豆包',
  gemini: 'Gemini',
  kimi: 'Kimi',
  zhipu: '智谱',
  openrouter: 'OpenRouter',
};

function formatLlmApiError(status: number, errText: string, provider: LLMProvider): string {
  const label = PROVIDER_LABELS[provider];
  const lower = errText.toLowerCase();
  if (status === 402 || lower.includes('insufficient balance')) {
    return `${label} API 余额不足 (402)。请到 ${label} 控制台充值，或在 .env.local 把 LLM_PROVIDER / GRADER_LLM_PROVIDER 换成有余额的 provider 后重启 dev server。`;
  }
  if (status === 401) {
    return `${label} API Key 无效 (401)。请检查 .env.local 中的 ${PROVIDERS[provider].apiKeyEnv}。`;
  }
  return `LLM API error ${status}: ${errText}`;
}

export async function* streamLLM(
  messages: LLMMessage[],
  provider?: LLMProvider,
  signal?: AbortSignal,
): AsyncGenerator<string, void, unknown> {
  const p = resolveProvider(provider);
  const config = PROVIDERS[p];
  const apiKey = process.env[config.apiKeyEnv];
  if (!apiKey) throw new Error(`Missing API key: ${config.apiKeyEnv}`);

  if (config.protocol === 'openai') {
    yield* streamOpenAICompatible(config, apiKey, messages, p, signal);
  } else {
    yield* streamAnthropic(config, apiKey, messages, signal);
  }
}

async function* streamOpenAICompatible(
  config: ProviderConfig,
  apiKey: string,
  messages: LLMMessage[],
  provider: LLMProvider,
  signal?: AbortSignal,
): AsyncGenerator<string, void, unknown> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    stream: true,
    temperature: 0.3,
  };

  // 豆包专属: 关闭深度思考。不关的话会先输出长思考链,污染流式渲染。
  if (provider === 'doubao') {
    body.thinking = { type: 'disabled' };
  }

  const res = await fetch(`${config.baseURL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => '');
    throw new Error(formatLlmApiError(res.status, errText, provider));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    if (signal?.aborted) {
      await reader.cancel().catch(() => {});
      throw new DOMException('Aborted', 'AbortError');
    }
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data: ')) continue;
      const data = trimmed.slice(6);
      if (data === '[DONE]') return;
      try {
        const parsed = JSON.parse(data);
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) yield delta;
      } catch {}
    }
  }
}

async function* streamAnthropic(
  config: ProviderConfig,
  apiKey: string,
  messages: LLMMessage[],
  signal?: AbortSignal,
): AsyncGenerator<string, void, unknown> {
  // Anthropic 的 system 是单独字段,不在 messages 数组里
  const systemMessages = messages.filter((m) => m.role === 'system');
  const otherMessages = messages.filter((m) => m.role !== 'system');
  const system = systemMessages.map((m) => m.content).join('\n\n');

  const res = await fetch(`${config.baseURL}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 8192,
      system: system || undefined,
      messages: otherMessages,
      stream: true,
      temperature: 0.3,
    }),
    signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Anthropic API error ${res.status}: ${errText}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  // Anthropic SSE 格式:event: <type>\ndata: <json>\n\n
  // 我们只关心 content_block_delta 事件里的 text_delta
  while (true) {
    if (signal?.aborted) {
      await reader.cancel().catch(() => {});
      throw new DOMException('Aborted', 'AbortError');
    }
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data: ')) continue;
      const data = trimmed.slice(6);
      if (data === '[DONE]') return;
      try {
        const parsed = JSON.parse(data);
        if (parsed.type === 'content_block_delta' && parsed.delta?.type === 'text_delta') {
          yield parsed.delta.text as string;
        }
      } catch {}
    }
  }
}

// 非流式调用（用于反向核查）
export async function completeLLM(
  messages: LLMMessage[],
  provider?: LLMProvider,
  options: { temperature?: number; responseFormat?: 'json' } = {},
): Promise<string> {
  const p = resolveProvider(provider);
  const config = PROVIDERS[p];
  const apiKey = process.env[config.apiKeyEnv];
  if (!apiKey) throw new Error(`Missing API key: ${config.apiKeyEnv}`);

  if (config.protocol === 'openai') {
    return completeOpenAICompatible(config, apiKey, messages, options, p);
  }
  return completeAnthropic(config, apiKey, messages, options);
}

async function completeOpenAICompatible(
  config: ProviderConfig,
  apiKey: string,
  messages: LLMMessage[],
  options: { temperature?: number; responseFormat?: 'json' },
  provider: LLMProvider,
): Promise<string> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    stream: false,
    temperature: options.temperature ?? 0.1,
  };
  if (options.responseFormat === 'json') {
    body.response_format = { type: 'json_object' };
  }

  // 豆包专属:关闭深度思考
  if (provider === 'doubao') {
    body.thinking = { type: 'disabled' };
  }

  const res = await fetch(`${config.baseURL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(formatLlmApiError(res.status, errText, provider));
  }

  const data = (await res.json()) as {
    choices: Array<{ message: { content: string } }>;
  };
  return data.choices[0]?.message?.content ?? '';
}

async function completeAnthropic(
  config: ProviderConfig,
  apiKey: string,
  messages: LLMMessage[],
  options: { temperature?: number },
): Promise<string> {
  const systemMessages = messages.filter((m) => m.role === 'system');
  const otherMessages = messages.filter((m) => m.role !== 'system');
  const system = systemMessages.map((m) => m.content).join('\n\n');

  const res = await fetch(`${config.baseURL}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 8192,
      system: system || undefined,
      messages: otherMessages,
      stream: false,
      temperature: options.temperature ?? 0.1,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Anthropic API error ${res.status}: ${errText}`);
  }

  const data = (await res.json()) as {
    content: Array<{ type: string; text?: string }>;
  };
  return data.content
    .filter((c) => c.type === 'text' && c.text)
    .map((c) => c.text)
    .join('');
}
