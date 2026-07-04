'use client';

import { useEffect, useState } from 'react';

export type Provider =
  | 'deepseek'
  | 'tongyi'
  | 'claude'
  | 'doubao'
  | 'gemini'
  | 'kimi'
  | 'zhipu'
  | 'openrouter';

type ProviderInfo = {
  id: Provider;
  name: string;
  subtitle: string;
  description: string;
  badge?: string;
  badgeColor?: string;
};

const PROVIDERS: ProviderInfo[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek V4 Pro',
    subtitle: '中文强 · 便宜 · 国内直连',
    description: '日常使用最优。报告质量稳定,成本最低（单次研究 < ¥0.5）。可用 DEEPSEEK_MODEL 切换到 V4 Flash。',
    badge: '推荐',
    badgeColor: '#34a853',
  },
  {
    id: 'tongyi',
    name: '通义 Qwen-Plus',
    subtitle: '中文强 · 阿里云 · 适合做核查',
    description: '中文产业研究质量与 DeepSeek 接近。后续用作跨模型核查器。',
  },
  {
    id: 'claude',
    name: 'Claude Sonnet 4.5',
    subtitle: '指令遵循最强 · 长上下文 200K',
    description: '报告结构性和谨慎度更高。成本约为 DeepSeek 的 10 倍,适合关键研究。',
    badge: '高质量',
    badgeColor: '#1a56db',
  },
  {
    id: 'doubao',
    name: '豆包 Seed 2.1',
    subtitle: '字节方舟 · 中文强 · 需关闭思考链',
    description: '已在请求层关闭 thinking，避免思考链文本污染流式输出。',
    badge: '新接入',
    badgeColor: '#722ed1',
  },
  {
    id: 'gemini',
    name: 'Gemini 3.5 Flash',
    subtitle: '长上下文 · 多语言强 · Google',
    description: '适合长材料综合、跨语言研究和复杂推理。可用 GEMINI_MODEL 覆盖具体模型。',
    badge: '热门',
    badgeColor: '#1a73e8',
  },
  {
    id: 'kimi',
    name: 'Kimi K2.6',
    subtitle: '中文强 · 长上下文 · Moonshot',
    description: '适合中文资料密集型研究和长上下文分析。可用 KIMI_MODEL 覆盖具体模型。',
    badge: '热门',
    badgeColor: '#111827',
  },
  {
    id: 'zhipu',
    name: 'GLM-5.2',
    subtitle: '国产旗舰 · 长上下文 · Agent 强',
    description: '适合中文研究、结构化输出和工具型任务。可用 ZHIPU_MODEL 覆盖具体模型。',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    subtitle: '一把 Key 调 Claude / GPT / Gemini',
    description: '适合快速试最新热门模型。默认 Claude Sonnet latest，可用 OPENROUTER_MODEL 切换。',
    badge: '灵活',
    badgeColor: '#ea580c',
  },
];

export function ModelSelector({
  value,
  onChange,
}: {
  value: Provider;
  onChange: (p: Provider) => void;
}) {
  // 翻译类浏览器扩展（如 Relingo）会在 hydration 前改写 DOM，导致 SSR 文本不一致。
  // 仅在客户端挂载按钮列表，避免无意义的 hydration mismatch。
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 13, color: '#444', marginBottom: 6, fontWeight: 600 }}>
        模型选择
      </div>
      {mounted ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {PROVIDERS.map((p) => {
            const active = value === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChange(p.id)}
                style={{
                  padding: '8px 12px',
                  fontSize: 12,
                  background: active ? '#000' : '#fff',
                  color: active ? '#fff' : '#444',
                  border: `1px solid ${active ? '#000' : '#ddd'}`,
                  borderRadius: 6,
                  cursor: 'pointer',
                  textAlign: 'left',
                  minWidth: 220,
                  position: 'relative',
                }}
                title={p.description}
              >
                {p.badge && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      fontSize: 9,
                      padding: '1px 5px',
                      background: p.badgeColor,
                      color: '#fff',
                      borderRadius: 3,
                      fontWeight: 600,
                    }}
                  >
                    {p.badge}
                  </span>
                )}
                <div style={{ fontWeight: 600, marginBottom: 2 }}>{p.name}</div>
                <div style={{ fontSize: 11, opacity: 0.8 }}>{p.subtitle}</div>
              </button>
            );
          })}
        </div>
      ) : (
        <div style={{ minHeight: 72 }} aria-hidden />
      )}
    </div>
  );
}
