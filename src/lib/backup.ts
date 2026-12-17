import type { AppData } from '../types';
import { todayKey } from './date';
import { normalizeData } from './storage';

export interface BackupPreview {
  data: AppData;
  days: number;
  modules: number;
  archives: number;
}

export type ImportMode = 'partial' | 'append' | 'replace';

export interface ImportPlan {
  /** Current content days that the backup will replace. */
  overwritten: number;
  /** Backup content days that fill dates without current content. */
  added: number;
  /** Current content days that stay untouched. */
  kept: number;
  addedModules: number;
  /** Backup archives whose id does not exist yet. */
  addedArchives: number;
  /** Partial mode only: backup archives that replace an existing id. */
  replacedArchives: number;
}

function dayHasContent(entry: AppData['days'][string] | undefined): boolean {
  return !!entry && Object.values(entry.values).some((value) => value.trim().length > 0);
}

export function planImport(current: AppData, incoming: AppData, mode: ImportMode): ImportPlan {
  if (mode === 'replace') {
    const days = Object.values(incoming.days).filter(dayHasContent).length;
    return {
      overwritten: 0,
      added: days,
      kept: 0,
      addedModules: incoming.modules.length,
      addedArchives: incoming.archives.length,
      replacedArchives: 0,
    };
  }

  const currentModuleIds = new Set(current.modules.map((module) => module.id));
  const addedModules = incoming.modules.filter((module) => !currentModuleIds.has(module.id)).length;
  const currentArchiveIds = new Set(current.archives.map((archive) => archive.id));
  const addedArchives = incoming.archives.filter((archive) => !currentArchiveIds.has(archive.id)).length;
  const replacedArchives = incoming.archives.length - addedArchives;

  const incomingDates = new Set(Object.keys(incoming.days));
  let overwritten = 0;
  let added = 0;
  let kept = 0;

  for (const date of incomingDates) {
    const currentHas = dayHasContent(current.days[date]);
    const incomingHas = dayHasContent(incoming.days[date]);
    if (mode === 'partial') {
      if (currentHas) overwritten += 1;
      else if (incomingHas) added += 1;
    } else if (!currentHas && incomingHas) {
      added += 1;
    }
  }
  for (const [date, entry] of Object.entries(current.days)) {
    if (!dayHasContent(entry)) continue;
    if (mode === 'partial' && incomingDates.has(date)) continue;
    kept += 1;
  }

  return {
    overwritten,
    added,
    kept,
    addedModules,
    addedArchives,
    replacedArchives: mode === 'partial' ? replacedArchives : 0,
  };
}

/**
 * partial: backup days replace the same date, other current days stay.
 * append: only fill gaps without overwriting any existing day or archive.
 * replace: use the backup as-is.
 * Partial and append keep current AI config, templates and style prompt.
 */
export function applyImport(current: AppData, incoming: AppData, mode: ImportMode): AppData {
  if (mode === 'replace') return incoming;

  const currentModuleIds = new Set(current.modules.map((module) => module.id));
  const extraModules = incoming.modules.filter((module) => !currentModuleIds.has(module.id));
  const modules = extraModules.length ? [...current.modules, ...extraModules] : current.modules;

  if (mode === 'partial') {
    const replacedDates = new Set(Object.keys(incoming.days));
    const restores: AppData['restores'] = { ...current.restores };
    for (const date of replacedDates) delete restores[date];
    for (const [date, entry] of Object.entries(incoming.restores)) {
      if (replacedDates.has(date)) restores[date] = entry;
    }

    const archiveMap = new Map(current.archives.map((archive) => [archive.id, archive] as const));
    for (const archive of incoming.archives) archiveMap.set(archive.id, archive);
    const archives = Array.from(archiveMap.values()).sort((a, b) => b.createdAt - a.createdAt);

    return {
      ...current,
      modules,
      days: { ...current.days, ...incoming.days },
      archives,
      restores,
    };
  }

  const days: AppData['days'] = { ...current.days };
  const restores: AppData['restores'] = { ...current.restores };
  const addedDates = new Set<string>();
  for (const [date, entry] of Object.entries(incoming.days)) {
    if (dayHasContent(current.days[date]) || !dayHasContent(entry)) continue;
    days[date] = entry;
    addedDates.add(date);
  }
  for (const [date, entry] of Object.entries(incoming.restores)) {
    if (addedDates.has(date) && !restores[date]) restores[date] = entry;
  }

  const archives = [...current.archives];
  const existingArchiveIds = new Set(current.archives.map((archive) => archive.id));
  for (const archive of incoming.archives) {
    if (existingArchiveIds.has(archive.id)) continue;
    archives.push(archive);
    existingArchiveIds.add(archive.id);
  }
  archives.sort((a, b) => b.createdAt - a.createdAt);

  return {
    ...current,
    modules,
    days,
    archives,
    restores,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function backupFileName(): string {
  return `日报备份-${todayKey()}.json`;
}

export function serializeBackup(data: AppData): string {
  return JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2);
}

export function parseBackup(text: string): BackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效的 JSON，请选择由本工具导出的备份文件');
  }
  if (!isRecord(parsed) || typeof parsed.version !== 'number') {
    throw new Error('这不是日报小工具导出的备份文件');
  }
  if (parsed.version !== 2) {
    throw new Error('备份文件版本不受支持，请使用当前版本导出的备份');
  }
  const data = normalizeData(parsed);
  if (!data) {
    throw new Error('这不是日报小工具导出的备份文件');
  }
  const days = Object.values(data.days).filter((entry) =>
    Object.values(entry.values).some((value) => value.trim().length > 0),
  ).length;
  return { data, days, modules: data.modules.length, archives: data.archives.length };
}
