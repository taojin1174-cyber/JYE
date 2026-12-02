// 统一的模型调用层。默认走 Google AI Studio 的 Gemini 免费层：$0、不需要绑卡、不需外币支付。
// 采集器（collect.mjs）与补齐脚本（factory-enrich.mjs）共用这一份实现，切 provider 只改 config.json。
//
// 关键事实（2026-12-02 核对）：
//   - GitHub Models 已于 2026-07-30 全面下线，不能再作为免费通道。
//   - Google AI Studio 免费层：gemini-3.5-flash-lite 标价 $0，约 15 RPM / 250K TPM / 500 RPD，无需信用卡。
//   - Groq 免费层：无需信用卡，qwen3.8-27b 约 30 RPM / 250 RPD / 70K TPM。
// 免费层的代价：Google 可能用免费层请求改进其产品，因此只发公开网页正文，不发送任何内部资料。

export const PROVIDERS = {
  gemini: {
    kind: 'openai',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    keyEnv: 'GEMINI_API_KEY',
    label: 'Google AI Studio · Gemini 免费层（$0）',
    defaultModel: 'gemini-3.5-flash-lite',
  },
  groq: {
    kind: 'openai',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    keyEnv: 'GROQ_API_KEY',
    label: 'Groq 免费层（$0）',
    defaultModel: 'qwen/qwen3.8-27b',
  },
  anthropic: {
    kind: 'anthropic',
    url: 'https://api.anthropic.com/v1/messages',
    keyEnv: 'ANTHROPIC_API_KEY',
    label: 'Anthropic（按量付费，无免费额度）',
    defaultModel: 'claude-haiku-5-5',
  },
};

// 自动选择顺序：谁有密钥就用谁，免费层在前，付费层兜底。
// 这样「先跑通、后换免费」不会中断：当前只有 Anthropic 密钥时继续用 Anthropic，
// 补上 GEMINI_API_KEY 后下一次运行自动切到免费层，不必改代码。
export const AUTO_ORDER = ['gemini', 'groq', 'anthropic'];

export function pickProviderName(cfg = {}, env = {}) {
  const raw = String(cfg?.provider || 'auto').toLowerCase();
  if (raw !== 'auto') return raw;
  return AUTO_ORDER.find((k) => env[PROVIDERS[k].keyEnv]) || AUTO_ORDER[0];
}

export function resolveProvider(cfg = {}, env = {}) {
  const name = pickProviderName(cfg, env);
  const p = PROVIDERS[name];
  if (!p) throw new Error(`未知的 AI provider：${name}（可选 auto 或 ${Object.keys(PROVIDERS).join(' / ')}）`);
  return {
    name,
    kind: p.kind,
    url: p.url,
    keyEnv: p.keyEnv,
    label: p.label,
    // 由 auto 解析出来的 provider，调用方不应再传别的 provider 的型号，统一用默认型号
    model: cfg?.model || p.defaultModel,
    maxTokens: Number(cfg?.max_tokens) || 700,
  };
}

// 返回 { text, inputTokens, outputTokens, model, provider }。
// 429/5xx 自动退避重试：免费层有每分钟限额，偶发 429 属正常，不该让整轮采集失败。
export async function callAI({
  cfg, env, system, user,
  fetchImpl = fetch,
  sleepFn = (ms) => new Promise((r) => setTimeout(r, ms)),
  timeoutMs = 60000,
  retries = 2,
  log = () => {},
}) {
  const p = resolveProvider(cfg, env);
  const key = env?.[p.keyEnv];
  if (!key) throw new Error(`缺少环境变量 ${p.keyEnv}（provider=${p.name}）`);

  const body = p.kind === 'anthropic'
    ? { model: p.model, max_tokens: p.maxTokens, system, messages: [{ role: 'user', content: user }] }
    : {
      model: p.model,
      max_tokens: p.maxTokens,
      temperature: 0,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    };
  const headers = p.kind === 'anthropic'
    ? { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }
    : { 'content-type': 'application/json', authorization: `Bearer ${key}` };

  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      const wait = 2500 * attempt;
      log(`模型接口返回限流或临时错误，${wait}ms 后重试（${attempt}/${retries}）`);
      await sleepFn(wait);
    }
    const res = await fetchImpl(p.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 429 || res.status >= 500) {
      const detail = await res.text().catch(() => '');
      lastErr = new Error(`${p.name} HTTP ${res.status}${detail ? ` ${String(detail).slice(0, 160)}` : ''}`);
      continue;
    }
    if (!res.ok) {
      // 把响应体带进错误信息：模型名写错、额度用尽、地区受限都会在这里显形，便于在 Actions 日志直接定位。
      const detail = await res.text().catch(() => '');
      throw new Error(`${p.name} HTTP ${res.status}${detail ? ` ${String(detail).slice(0, 200)}` : ''}`);
    }
    const j = await res.json();
    if (p.kind === 'anthropic') {
      return {
        text: (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(''),
        inputTokens: j.usage?.input_tokens || 0,
        outputTokens: j.usage?.output_tokens || 0,
        model: p.model,
        provider: p.name,
      };
    }
    const msg = j.choices?.[0]?.message?.content;
    return {
      text: Array.isArray(msg) ? msg.map((x) => x?.text ?? '').join('') : String(msg ?? ''),
      inputTokens: j.usage?.prompt_tokens || 0,
      outputTokens: j.usage?.completion_tokens || 0,
      model: p.model,
      provider: p.name,
    };
  }
  throw lastErr ?? new Error('模型接口调用失败');
}
