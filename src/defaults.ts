import type { AIConfig, AIProvider, AppData } from './types';

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const DEEPSEEK_PROVIDER: AIProvider = {
  id: 'deepseek',
  name: 'DeepSeek',
  protocol: 'openai',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  apiKey: '',
};

export const DEFAULT_AI: AIConfig = {
  activeId: DEEPSEEK_PROVIDER.id,
  providers: [{ ...DEEPSEEK_PROVIDER }],
};

/** Shared language-style prompt for daily polish, weekly and monthly reports. */
export const DEFAULT_STYLE_PROMPT = [
  '你是一名资深的中文职场写作顾问，擅长把零散的工作记录整理成正式、专业、可直接提交给领导的书面材料。',
  '语言风格要求：',
  '1. 使用书面语，语气正式、克制、专业，避免口语化和流水账式罗列；',
  '2. 逻辑清晰、层次分明，句子通顺连贯，必要时先总述再分述；',
  '3. 在忠于原始记录的前提下，可以适当扩写和归纳，突出工作价值与实际产出；',
  '4. 不得编造事实、数字或成果，保留关键数据和专有名词；',
  '5. 输出纯文本，不使用 Markdown，只输出正文，不要任何解释、开场白或后缀。',
].join('\n');

export function createDefaultData(): AppData {
  return {
    version: 2,
    modules: [
      {
        id: uid(),
        title: '今日工作内容',
        placeholder: '完成了什么，结果如何\n关键数据和进展',
        pinned: false,
      },
      {
        id: uid(),
        title: '明日计划',
        placeholder: '明天重点推进的事项',
        pinned: false,
      },
      {
        id: uid(),
        title: '备注',
        placeholder: '需要记下的其他内容',
        pinned: false,
      },
    ],
    days: {},
    archives: [],
    ai: { activeId: DEFAULT_AI.activeId, providers: DEFAULT_AI.providers.map((p) => ({ ...p })) },
    templates: { daily: '', weekly: '', monthly: '' },
    stylePrompt: DEFAULT_STYLE_PROMPT,
    restores: {},
  };
}
