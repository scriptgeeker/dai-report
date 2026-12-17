export type AIProtocol = 'openai' | 'anthropic' | 'gemini';

export interface ModuleDef {
  id: string;
  title: string;
  placeholder: string;
  pinned: boolean;
}

export interface DayEntry {
  values: Record<string, string>;
  updatedAt: number;
}

export type ArchiveType = 'weekly' | 'monthly';

export interface Archive {
  id: string;
  type: ArchiveType;
  title: string;
  start: string;
  end: string;
  content: string;
  sourceDays: number;
  model?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AIProvider {
  id: string;
  name: string;
  protocol: AIProtocol;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface AIConfig {
  activeId: string;
  providers: AIProvider[];
}

export interface Templates {
  daily: string;
  weekly: string;
  monthly: string;
}

export interface RestoreEntry {
  /** Per-module values before backfill; null = entry written by older versions. */
  values: Record<string, string | null>;
  createdAt: number;
  /** Model that polished the backfilled content; absent for older restores. */
  model?: string;
}

export interface AppData {
  version: 2;
  modules: ModuleDef[];
  days: Record<string, DayEntry>;
  archives: Archive[];
  ai: AIConfig;
  templates: Templates;
  stylePrompt: string;
  restores: Record<string, RestoreEntry>;
}

export interface AIRequest {
  system: string;
  user: string;
}
