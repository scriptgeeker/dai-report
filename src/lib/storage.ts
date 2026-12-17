import { createDefaultData, DEEPSEEK_PROVIDER, uid } from '../defaults';
import { todayKey } from './date';
import type { AIConfig, AIProtocol, AIProvider, AppData, Archive, ModuleDef } from '../types';

const STORAGE_KEY = 'daily-report.v2';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The former per-type prompts were replaced by one shared style prompt. */
function loadStylePrompt(parsed: Record<string, unknown>, fallback: string): string {
  if (typeof parsed.stylePrompt === 'string') return parsed.stylePrompt;
  if (!isRecord(parsed.prompts)) return fallback;

  const legacyDefaults = [
    '你是一名资深的中文职场写作编辑',
    '你是一名资深的中文工作汇报助手',
  ];
  for (const key of ['polish', 'weekly', 'monthly']) {
    const value = parsed.prompts[key];
    if (
      typeof value === 'string' &&
      value.trim() &&
      !legacyDefaults.some((prefix) => value.startsWith(prefix))
    ) {
      return value;
    }
  }
  return fallback;
}

/** Built-in provider presets that older versions offered; used only to migrate saved settings. */
const LEGACY_PROVIDERS: Record<
  string,
  { name: string; protocol: AIProtocol; baseUrl: string; model: string }
> = {
  deepseek: {
    name: 'DeepSeek',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
  },
  moonshot: {
    name: 'Kimi',
    protocol: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'kimi-k3',
  },
  minimax: {
    name: 'MiniMax',
    protocol: 'openai',
    baseUrl: 'https://api.minimax.cn/v1',
    model: 'MiniMax-M3.1-Flash',
  },
  openai: {
    name: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-6-luna',
  },
  anthropic: {
    name: 'Anthropic Claude',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-5-5',
  },
  gemini: {
    name: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-3-flash',
  },
  ollama: {
    name: 'Ollama（本地）',
    protocol: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen3:8b',
  },
  custom: {
    name: '自定义服务商',
    protocol: 'openai',
    baseUrl: '',
    model: '',
  },
};

function readProviders(value: unknown): AIProvider[] | null {
  if (!Array.isArray(value)) return null;
  const providers: AIProvider[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id) continue;
    const builtIn = item.id === DEEPSEEK_PROVIDER.id;
    providers.push({
      id: item.id,
      name:
        typeof item.name === 'string' && item.name.trim()
          ? item.name
          : builtIn
            ? DEEPSEEK_PROVIDER.name
            : '自定义服务商',
      protocol: item.protocol === 'anthropic' || item.protocol === 'gemini' ? item.protocol : 'openai',
      baseUrl: typeof item.baseUrl === 'string' ? item.baseUrl : '',
      model: typeof item.model === 'string' ? item.model : '',
      apiKey: typeof item.apiKey === 'string' ? item.apiKey : '',
    });
  }
  return providers;
}

function loadAI(parsed: Record<string, unknown>, fallback: AIConfig): AIConfig {
  if (!isRecord(parsed.ai)) return fallback;
  const raw = parsed.ai;

  const stored = readProviders(raw.providers);
  if (stored) {
    if (!stored.some((p) => p.id === DEEPSEEK_PROVIDER.id)) stored.unshift({ ...DEEPSEEK_PROVIDER });
    const activeId =
      typeof raw.activeId === 'string' && stored.some((p) => p.id === raw.activeId)
        ? raw.activeId
        : stored[0].id;
    return { activeId, providers: stored };
  }

  // Older versions stored one `preset` plus per-preset keys and address overrides.
  const legacyPreset = typeof raw.preset === 'string' && raw.preset ? raw.preset : 'deepseek';
  const legacyBaseUrl = typeof raw.baseUrl === 'string' ? raw.baseUrl : '';
  const legacyModel = typeof raw.model === 'string' ? raw.model : '';
  const legacyProtocol: AIProtocol =
    raw.protocol === 'anthropic' || raw.protocol === 'gemini' ? raw.protocol : 'openai';

  const apiKeys: Record<string, string> = {};
  if (isRecord(raw.apiKeys)) {
    // Keys used to be stored per `preset::model`; keep the active model's key first.
    const current = raw.apiKeys[`${legacyPreset}::${legacyModel}`];
    if (typeof current === 'string' && current.trim()) apiKeys[legacyPreset] = current.trim();
    for (const [slot, value] of Object.entries(raw.apiKeys)) {
      if (typeof value !== 'string' || !value.trim()) continue;
      const separator = slot.indexOf('::');
      const provider = separator === -1 ? slot : slot.slice(0, separator);
      if (!apiKeys[provider]) apiKeys[provider] = value.trim();
    }
  }
  if (typeof raw.apiKey === 'string' && raw.apiKey.trim() && !apiKeys[legacyPreset]) {
    apiKeys[legacyPreset] = raw.apiKey.trim();
  }

  const configs: Record<string, { baseUrl: string; model: string }> = {};
  if (isRecord(raw.providerConfigs)) {
    for (const [id, value] of Object.entries(raw.providerConfigs)) {
      if (isRecord(value) && typeof value.baseUrl === 'string' && typeof value.model === 'string') {
        configs[id] = { baseUrl: value.baseUrl, model: value.model };
      }
    }
  }

  const deepseekConfig = configs.deepseek;
  const deepseekActive = legacyPreset === 'deepseek';
  const providers: AIProvider[] = [
    {
      ...DEEPSEEK_PROVIDER,
      baseUrl:
        deepseekConfig?.baseUrl || (deepseekActive && legacyBaseUrl) || LEGACY_PROVIDERS.deepseek.baseUrl,
      model: deepseekConfig?.model || (deepseekActive && legacyModel) || LEGACY_PROVIDERS.deepseek.model,
      apiKey: apiKeys.deepseek || '',
    },
  ];
  let activeId = deepseekActive ? DEEPSEEK_PROVIDER.id : '';

  const ids = new Set([legacyPreset, ...Object.keys(apiKeys), ...Object.keys(configs)]);
  for (const id of ids) {
    if (id === 'deepseek') continue;
    const active = id === legacyPreset;
    const config = configs[id];
    const legacy = LEGACY_PROVIDERS[id] ?? {
      name: '自定义服务商',
      protocol: legacyProtocol,
      baseUrl: '',
      model: '',
    };
    const baseUrl = config?.baseUrl || (active && legacyBaseUrl) || legacy.baseUrl;
    const model = config?.model || (active && legacyModel) || legacy.model;
    const apiKey = apiKeys[id] || '';
    if (!active && !config && !apiKey) continue;
    const providerId = id === 'custom' ? uid() : id;
    if (active) activeId = providerId;
    providers.push({
      id: providerId,
      name: legacy.name,
      protocol: active ? legacyProtocol : legacy.protocol,
      baseUrl,
      model,
      apiKey,
    });
  }

  return { activeId: activeId || DEEPSEEK_PROVIDER.id, providers };
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDateKey(value: unknown): value is string {
  return typeof value === 'string' && DATE_KEY_RE.test(value);
}

function asTimestamp(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : Date.now();
}

function normalizeDays(value: unknown): AppData['days'] {
  if (!isRecord(value)) return {};
  const days: AppData['days'] = {};
  for (const [date, entry] of Object.entries(value)) {
    if (!isDateKey(date) || !isRecord(entry) || !isRecord(entry.values)) continue;
    const values: Record<string, string> = {};
    for (const [moduleId, text] of Object.entries(entry.values)) {
      if (typeof text === 'string') values[moduleId] = text;
    }
    days[date] = { values, updatedAt: asTimestamp(entry.updatedAt) };
  }
  return days;
}

function normalizeArchives(value: unknown): Archive[] {
  if (!Array.isArray(value)) return [];
  const archives: Archive[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id) continue;
    if (item.type !== 'weekly' && item.type !== 'monthly') continue;
    if (!isDateKey(item.start) || !isDateKey(item.end)) continue;
    const title = typeof item.title === 'string' && item.title.trim() ? item.title : '';
    const model = typeof item.model === 'string' && item.model.trim() ? item.model.trim() : '';
    archives.push({
      id: item.id,
      type: item.type,
      title: title || `${item.type === 'weekly' ? '周报' : '月报'} · ${item.start} – ${item.end}`,
      start: item.start,
      end: item.end,
      content: typeof item.content === 'string' ? item.content : '',
      sourceDays: typeof item.sourceDays === 'number' && Number.isFinite(item.sourceDays) ? item.sourceDays : 0,
      ...(model ? { model } : {}),
      createdAt: asTimestamp(item.createdAt),
      updatedAt: asTimestamp(item.updatedAt),
    });
  }
  return archives;
}

function normalizeRestores(value: unknown): AppData['restores'] {
  if (!isRecord(value)) return {};
  const restores: AppData['restores'] = {};
  for (const [date, entry] of Object.entries(value)) {
    if (!isDateKey(date) || !isRecord(entry) || !isRecord(entry.values)) continue;
    const values: Record<string, string | null> = {};
    for (const [moduleId, text] of Object.entries(entry.values)) {
      if (typeof text === 'string' || text === null) values[moduleId] = text;
    }
    const model = typeof entry.model === 'string' && entry.model.trim() ? entry.model.trim() : '';
    restores[date] = {
      values,
      createdAt: asTimestamp(entry.createdAt),
      ...(model ? { model } : {}),
    };
  }
  return restores;
}

export function normalizeData(parsed: unknown): AppData | null {
  if (!isRecord(parsed) || parsed.version !== 2) return null;
  const fallback = createDefaultData();

  const modules = Array.isArray(parsed.modules)
    ? (parsed.modules as ModuleDef[])
        .filter((m) => isRecord(m) && typeof m.id === 'string' && m.id)
        .map((m) => ({
          id: m.id,
          title: typeof m.title === 'string' && m.title.trim() ? m.title : '未命名模块',
          placeholder: typeof m.placeholder === 'string' ? m.placeholder : '',
          pinned: Boolean(m.pinned),
        }))
    : fallback.modules;

  let days = normalizeDays(parsed.days);

  // Older versions stored pinned content in one global `shared` map; move it to today.
  const legacyShared = isRecord(parsed.shared) ? (parsed.shared as Record<string, string>) : {};
  const legacyModules = modules.filter(
    (module) => module.pinned && (legacyShared[module.id] || '').trim(),
  );
  if (legacyModules.length) {
    const today = todayKey();
    const seeded = { ...days };
    let touched = false;
    for (const module of legacyModules) {
      const hasOwnValue = Object.values(days).some((entry) => {
        const value = entry?.values?.[module.id];
        return value !== undefined && value.trim().length > 0;
      });
      if (hasOwnValue) continue;
      const entry = seeded[today] ?? { values: {}, updatedAt: Date.now() };
      seeded[today] = {
        values: { ...entry.values, [module.id]: legacyShared[module.id] },
        updatedAt: Date.now(),
      };
      touched = true;
    }
    if (touched) days = seeded;
  }

  return {
    version: 2,
    modules: modules.length ? modules : fallback.modules,
    days,
    archives: normalizeArchives(parsed.archives),
    ai: loadAI(parsed, fallback.ai),
    templates: isRecord(parsed.templates)
      ? {
          daily:
            typeof parsed.templates.daily === 'string'
              ? parsed.templates.daily
              : fallback.templates.daily,
          weekly:
            typeof parsed.templates.weekly === 'string'
              ? parsed.templates.weekly
              : fallback.templates.weekly,
          monthly:
            typeof parsed.templates.monthly === 'string'
              ? parsed.templates.monthly
              : fallback.templates.monthly,
        }
      : fallback.templates,
    stylePrompt: loadStylePrompt(parsed, fallback.stylePrompt),
    restores: normalizeRestores(parsed.restores),
  };
}

export function loadData(): AppData {
  const fallback = createDefaultData();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    return normalizeData(JSON.parse(raw)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveData(data: AppData): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedData(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
