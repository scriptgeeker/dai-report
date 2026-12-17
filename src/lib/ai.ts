import type { AIConfig, AIProvider, AIRequest } from '../types';

export function activeProvider(ai: AIConfig): AIProvider {
  return ai.providers.find((p) => p.id === ai.activeId) || ai.providers[0];
}

export function isBuiltInProvider(provider: AIProvider): boolean {
  return provider.id === 'deepseek';
}

export function apiKeyFor(provider: AIProvider): string {
  return provider.apiKey.trim();
}

export function isAIConfigured(ai: AIConfig): boolean {
  const provider = activeProvider(ai);
  if (!provider || !provider.baseUrl.trim() || !provider.model.trim()) return false;
  if (isBuiltInProvider(provider)) return apiKeyFor(provider).length > 0;
  return true;
}

function trimBase(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  if (!text) return `请求失败（HTTP ${res.status}）`;
  try {
    const data = JSON.parse(text);
    const message = data?.error?.message || data?.message || data?.error;
    if (typeof message === 'string' && message.trim()) return message.trim();
  } catch {
    /* not json */
  }
  return text.slice(0, 300);
}

function networkMessage(err: unknown): string {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return '请求已取消或超时';
  }
  if (err instanceof TypeError) {
    return '网络请求失败。可能是网络不可用，或该服务商限制了浏览器跨域请求（CORS）。';
  }
  if (err instanceof Error) return err.message;
  return '请求失败，请稍后重试';
}

export async function requestAI(
  ai: AIConfig,
  request: AIRequest,
  signal?: AbortSignal,
): Promise<string> {
  if (!isAIConfigured(ai)) {
    throw new Error('AI 尚未配置，请先在设置中填写接口地址、模型与 API Key。');
  }
  const provider = activeProvider(ai);

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 120_000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);

  try {
    let text: string;
    if (provider.protocol === 'anthropic') {
      text = await callAnthropic(provider, request, controller.signal);
    } else if (provider.protocol === 'gemini') {
      text = await callGemini(provider, request, controller.signal);
    } else {
      text = await callOpenAICompatible(provider, request, controller.signal);
    }
    const cleaned = text.trim();
    if (!cleaned) throw new Error('模型返回了空内容，请检查模型名称或服务商配置。');
    return cleaned;
  } catch (err) {
    if (signal?.aborted) throw new Error('已取消生成');
    if (controller.signal.aborted) throw new Error('请求超时（120 秒），请检查网络或稍后重试。');
    throw new Error(networkMessage(err));
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function extractMessageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part: { text?: string }) => part?.text || '').join('');
  }
  return '';
}

function thinkingParamVariants(provider: AIProvider): Record<string, unknown>[] {
  const model = provider.model.trim().toLowerCase();
  const host = hostOf(provider.baseUrl);

  if (isBuiltInProvider(provider) || host.endsWith('deepseek.com')) {
    return [{ thinking: { type: 'disabled' } }, {}];
  }
  if (host.endsWith('moonshot.cn') || host.endsWith('kimi.com')) {
    if (model.startsWith('kimi-k3')) return [{ reasoning_effort: 'low' }, {}];
    if (model.startsWith('kimi-k2.7-code')) return [{}];
    return [{ thinking: { type: 'disabled' } }, {}];
  }
  if (host.endsWith('minimax.cn') || host.endsWith('minimaxi.com')) {
    if (model.startsWith('minimax-m4')) return [{}];
    return [{ thinking: { type: 'disabled' } }, {}];
  }
  if (host === 'api.openai.com') {
    return [{ reasoning_effort: 'none' }, { reasoning_effort: 'low' }, {}];
  }
  if ((host === 'localhost' || host === '127.0.0.1') && provider.baseUrl.includes(':11434')) {
    return [{ reasoning_effort: 'none' }, {}];
  }
  if (model.startsWith('kimi-k3')) return [{ reasoning_effort: 'low' }, {}];
  if (model.startsWith('kimi-k2.7-code') || model.startsWith('minimax-m4')) return [{}];
  if (model.includes('qwen')) {
    return [{ enable_thinking: false }, { thinking: { type: 'disabled' } }, {}];
  }
  return [{ thinking: { type: 'disabled' } }, { enable_thinking: false }, {}];
}

async function callOpenAICompatible(
  provider: AIProvider,
  request: AIRequest,
  signal: AbortSignal,
): Promise<string> {
  const base = trimBase(provider.baseUrl);
  const key = apiKeyFor(provider);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;

  const variants = thinkingParamVariants(provider);
  let variantIndex = 0;
  let maxTokensKey: 'max_tokens' | 'max_completion_tokens' = 'max_tokens';

  // 不发送 temperature：部分推理模型只接受默认值 1。
  // 部分新模型不再支持 max_tokens，遇到报错时改用 max_completion_tokens 重试。
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const body: Record<string, unknown> = {
      model: provider.model.trim(),
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.user },
      ],
      [maxTokensKey]: 3000,
      ...variants[variantIndex],
    };

    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const message = await readError(res);
      if (res.status === 400 && maxTokensKey === 'max_tokens' && /max_tokens/i.test(message)) {
        maxTokensKey = 'max_completion_tokens';
        continue;
      }
      if ((res.status === 400 || res.status === 422) && variantIndex < variants.length - 1) {
        variantIndex += 1;
        continue;
      }
      throw new Error(message);
    }

    const data = (await res.json()) as {
      choices?: {
        finish_reason?: string;
        message?: { content?: unknown; reasoning_content?: unknown };
      }[];
    };
    const choice = data?.choices?.[0];
    const message = choice?.message;
    if (!message) {
      throw new Error('未能从服务商响应中解析出内容，请确认接口兼容 OpenAI Chat Completions。');
    }

    const text = extractMessageText(message.content);
    if (text.trim()) return text;

    const reasoning =
      typeof message.reasoning_content === 'string' ? message.reasoning_content : '';
    // 只有思考过程、没有正文：换下一组关闭参数再试。
    if (
      reasoning.trim() &&
      variantIndex < variants.length - 1 &&
      Object.keys(variants[variantIndex + 1]).length > 0
    ) {
      variantIndex += 1;
      continue;
    }
    if (reasoning.trim()) {
      throw new Error('模型只返回了思考过程，没有给出正文。请更换模型或关闭思考模式后重试。');
    }
    throw new Error('模型返回了空内容，请检查模型名称或服务商配置。');
  }

  throw new Error('模型多次返回空内容，请更换模型或稍后重试。');
}

async function callAnthropic(
  provider: AIProvider,
  request: AIRequest,
  signal: AbortSignal,
): Promise<string> {
  const base = trimBase(provider.baseUrl);
  const url = base.endsWith('/v1') ? `${base}/messages` : `${base}/v1/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKeyFor(provider),
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: provider.model.trim(),
      max_tokens: 4000,
      system: request.system,
      messages: [{ role: 'user', content: request.user }],
    }),
    signal,
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = await res.json();
  const blocks = data?.content;
  if (Array.isArray(blocks)) {
    return blocks
      .filter((block: { type?: string }) => block?.type === 'text')
      .map((block: { text?: string }) => block.text || '')
      .join('');
  }
  throw new Error('未能从 Anthropic 响应中解析出内容。');
}

function geminiThinkingConfig(model: string): Record<string, unknown> | null {
  const m = model.trim().toLowerCase();
  if (m.startsWith('gemini-3')) {
    const minor = Number(/^gemini-3(?:\.(\d+))?/.exec(m)?.[1] || 0);
    // Gemini 3 无法完全关闭思考，只能把思考级别降到最低；3.7 起不再接受 minimal。
    if (/-pro/.test(m) || minor >= 7) return { thinkingLevel: 'low' };
    return { thinkingLevel: 'minimal' };
  }
  if (m.startsWith('gemini-2.5')) {
    // 2.5 Pro 无法关闭思考；2.5 Flash / Flash-Lite 可用 0 预算关闭。
    if (/-pro/.test(m)) return null;
    return { thinkingBudget: 0 };
  }
  return null;
}

async function callGemini(provider: AIProvider, request: AIRequest, signal: AbortSignal): Promise<string> {
  const base = trimBase(provider.baseUrl);
  const versioned = base.endsWith('/v1beta') ? base : `${base}/v1beta`;
  const model = encodeURIComponent(provider.model.trim());
  const key = encodeURIComponent(apiKeyFor(provider));
  const thinking = geminiThinkingConfig(provider.model);
  const payloads: Record<string, unknown>[] = [{}];
  if (thinking) payloads.unshift({ generationConfig: { thinkingConfig: thinking } });

  let lastError = '';
  for (let attempt = 0; attempt < payloads.length; attempt += 1) {
    const res = await fetch(`${versioned}/models/${model}:generateContent?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: 'user', parts: [{ text: request.user }] }],
        ...payloads[attempt],
      }),
      signal,
    });
    if (!res.ok) {
      lastError = await readError(res);
      if ((res.status === 400 || res.status === 422) && attempt < payloads.length - 1) continue;
      throw new Error(lastError);
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      return parts.map((part: { text?: string }) => part?.text || '').join('');
    }
    throw new Error('未能从 Gemini 响应中解析出内容，请确认模型名称是否正确。');
  }
  throw new Error(lastError || '未能从 Gemini 响应中解析出内容，请确认模型名称是否正确。');
}

export async function listModels(ai: AIConfig, signal?: AbortSignal): Promise<string[]> {
  const provider = activeProvider(ai);
  if (!provider?.baseUrl.trim()) throw new Error('请先填写接口地址。');
  if (isBuiltInProvider(provider) && !apiKeyFor(provider)) {
    throw new Error('请先填写 API Key。');
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30_000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);

  try {
    let ids: string[];
    if (provider.protocol === 'anthropic') {
      ids = await listAnthropicModels(provider, controller.signal);
    } else if (provider.protocol === 'gemini') {
      ids = await listGeminiModels(provider, controller.signal);
    } else {
      ids = await listOpenAICompatibleModels(provider, controller.signal);
    }
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) throw new Error('服务商没有返回可用的对话模型。');
    unique.sort((a, b) => a.localeCompare(b));
    return unique;
  } catch (err) {
    if (signal?.aborted) throw new Error('已取消');
    if (controller.signal.aborted) throw new Error('获取模型列表超时，请检查网络或接口地址。');
    throw new Error(networkMessage(err));
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function listOpenAICompatibleModels(
  provider: AIProvider,
  signal: AbortSignal,
): Promise<string[]> {
  const base = trimBase(provider.baseUrl);
  const key = apiKeyFor(provider);
  const res = await fetch(`${base}/models`, {
    headers: key ? { Authorization: `Bearer ${key}` } : {},
    signal,
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = await res.json();
  const items = data?.data;
  if (!Array.isArray(items)) throw new Error('未能解析模型列表，请确认接口兼容 OpenAI。');
  return items.map((item: { id?: string }) => item?.id || '');
}

async function listAnthropicModels(provider: AIProvider, signal: AbortSignal): Promise<string[]> {
  const base = trimBase(provider.baseUrl);
  const url = base.endsWith('/v1') ? `${base}/models?limit=1000` : `${base}/v1/models?limit=1000`;
  const res = await fetch(url, {
    headers: {
      'x-api-key': apiKeyFor(provider),
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    signal,
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = await res.json();
  const items = data?.data;
  if (!Array.isArray(items)) throw new Error('未能解析模型列表。');
  return items.map((item: { id?: string }) => item?.id || '');
}

async function listGeminiModels(provider: AIProvider, signal: AbortSignal): Promise<string[]> {
  const base = trimBase(provider.baseUrl);
  const versioned = base.endsWith('/v1beta') ? base : `${base}/v1beta`;
  const ids: string[] = [];
  let pageToken = '';
  for (let page = 0; page < 5; page += 1) {
    const params = new URLSearchParams({ pageSize: '1000', key: apiKeyFor(provider) });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await fetch(`${versioned}/models?${params.toString()}`, { signal });
    if (!res.ok) throw new Error(await readError(res));
    const data = await res.json();
    const models = data?.models;
    if (!Array.isArray(models)) throw new Error('未能解析模型列表。');
    for (const model of models) {
      const methods = model?.supportedGenerationMethods;
      if (!Array.isArray(methods) || methods.includes('generateContent')) {
        ids.push(String(model?.name || '').replace(/^models\//, ''));
      }
    }
    pageToken = typeof data?.nextPageToken === 'string' ? data.nextPageToken : '';
    if (!pageToken) break;
  }
  return ids;
}

export async function testAIConnection(ai: AIConfig, signal?: AbortSignal): Promise<string> {
  const reply = await requestAI(
    ai,
    {
      system: '你是一个连接测试助手。',
      user: '请只回复两个字：成功',
    },
    signal,
  );
  return reply.slice(0, 40);
}
