import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppData, Archive, ArchiveType, AIConfig, Templates } from './types';
import { uid } from './defaults';
import { loadData, saveData } from './lib/storage';
import type { ImportMode } from './lib/backup';
import { hasRangeContent, dayHasContent, moduleValue, dayReportText } from './lib/content';
import { isAIConfigured } from './lib/ai';
import { copyText } from './lib/text';
import { buildPolishPrompt } from './lib/prompts';
import { todayKey } from './lib/date';
import { TopBar } from './components/TopBar';
import { Calendar } from './components/Calendar';
import { ArchiveSection } from './components/ArchiveSection';
import { DailyEditor } from './components/DailyEditor';
import { SearchDialog } from './components/SearchDialog';
import { AISettingsDialog } from './components/AISettingsDialog';
import { ModuleManagerDialog } from './components/ModuleManagerDialog';
import { PolishDialog } from './components/PolishDialog';
import { GeneratorDialog } from './components/GeneratorDialog';
import { ArchiveDialog } from './components/ArchiveDialog';
import { DayPreviewDialog } from './components/DayPreviewDialog';
import { DataDialog } from './components/DataDialog';
import { Toast, type ToastKind, type ToastState } from './components/Toast';
import type { SearchResult } from './lib/search';

type DialogState =
  | { kind: 'search' }
  | { kind: 'settings' }
  | { kind: 'modules' }
  | { kind: 'polish'; date: string }
  | { kind: 'day-preview'; date: string }
  | { kind: 'generate'; type: ArchiveType; dates: string[]; start: string; end: string; nonce: number }
  | { kind: 'archive'; id: string }
  | { kind: 'data' }
  | null;

export default function App() {
  const [data, setData] = useState<AppData>(() => loadData());
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [saveState, setSaveState] = useState<'saving' | 'saved'>('saved');
  const [savedAt, setSavedAt] = useState(() => Date.now());
  const toastTimer = useRef<number | undefined>(undefined);

  const notify = useCallback((message: string, kind: ToastKind = 'info') => {
    setToast({ id: Date.now() + Math.random(), message, kind });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const closeDialog = useCallback(() => setDialog(null), []);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => {
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      const ok = saveData(data);
      if (ok) {
        setSaveState('saved');
        setSavedAt(Date.now());
      } else {
        notify('本地保存失败，请检查浏览器存储空间', 'error');
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [data, notify]);

  useEffect(() => {
    const flush = () => {
      saveData(data);
    };
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, [data]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setDialog((prev) => (prev === null || prev.kind === 'search' ? { kind: 'search' } : prev));
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const aiReady = isAIConfigured(data.ai);

  function requireAI(): boolean {
    if (aiReady) return true;
    setDialog({ kind: 'settings' });
    notify('请先在 AI 设置中配置服务商与密钥', 'info');
    return false;
  }

  function changeValue(moduleId: string, value: string) {
    setData((prev) => {
      const entry = prev.days[selectedDate] ?? { values: {}, updatedAt: Date.now() };
      return {
        ...prev,
        days: {
          ...prev.days,
          [selectedDate]: {
            values: { ...entry.values, [moduleId]: value },
            updatedAt: Date.now(),
          },
        },
      };
    });
  }

  function togglePin(moduleId: string) {
    const module = data.modules.find((m) => m.id === moduleId);
    if (!module) return;
    const wasPinned = module.pinned;

    setData((prev) => {
      const target = prev.modules.find((m) => m.id === moduleId);
      if (!target) return prev;

      if (!target.pinned) {
        return {
          ...prev,
          modules: prev.modules.map((m) => (m.id === moduleId ? { ...m, pinned: true } : m)),
        };
      }

      // Keep what is currently visible on this date when carry-over is turned off.
      const entry = prev.days[selectedDate];
      const displayed = moduleValue(prev, selectedDate, target);
      let days = prev.days;
      if (entry?.values[moduleId] === undefined && displayed.trim()) {
        days = {
          ...prev.days,
          [selectedDate]: {
            values: { ...(entry?.values || {}), [moduleId]: displayed },
            updatedAt: Date.now(),
          },
        };
      }
      return {
        ...prev,
        modules: prev.modules.map((m) => (m.id === moduleId ? { ...m, pinned: false } : m)),
        days,
      };
    });

    notify(
      wasPinned
        ? '已关闭自动带入，各日期内容互不影响'
        : '已开启自动带入：没有内容的日期会沿用之前最近一次填写',
      'success',
    );
  }

  function addModule(title: string) {
    setData((prev) => ({
      ...prev,
      modules: [
        ...prev.modules,
        { id: uid(), title, placeholder: '在这里填写内容…', pinned: false },
      ],
    }));
    notify('已添加模块', 'success');
  }

  function renameModule(id: string, title: string) {
    setData((prev) => ({
      ...prev,
      modules: prev.modules.map((m) => (m.id === id ? { ...m, title } : m)),
    }));
  }

  function deleteModule(id: string) {
    setData((prev) => {
      const days: AppData['days'] = {};
      for (const [date, entry] of Object.entries(prev.days)) {
        const values = { ...entry.values };
        delete values[id];
        days[date] = { ...entry, values };
      }
      const restores: AppData['restores'] = {};
      for (const [date, entry] of Object.entries(prev.restores)) {
        const values = { ...entry.values };
        delete values[id];
        if (Object.keys(values).length) restores[date] = { ...entry, values };
      }
      return {
        ...prev,
        modules: prev.modules.filter((m) => m.id !== id),
        days,
        restores,
      };
    });
    notify('已删除模块及其所有记录', 'info');
  }

  function reorderModules(id: string, toIndex: number) {
    setData((prev) => {
      const from = prev.modules.findIndex((m) => m.id === id);
      if (from < 0 || toIndex < 0 || toIndex >= prev.modules.length || from === toIndex) {
        return prev;
      }
      const modules = [...prev.modules];
      const [moved] = modules.splice(from, 1);
      modules.splice(toIndex, 0, moved);
      return { ...prev, modules };
    });
  }

  function saveSettings(ai: AIConfig, templates: Templates, stylePrompt: string) {
    setData((prev) => ({ ...prev, ai, templates, stylePrompt }));
    notify('AI 设置已保存', 'success');
  }

  function backfillPolish(date: string, values: Record<string, string>, model: string) {
    setData((prev) => {
      const snapshot: Record<string, string> = {};
      let days = prev.days;
      let changed = false;

      for (const [moduleId, value] of Object.entries(values)) {
        const module = prev.modules.find((m) => m.id === moduleId);
        if (!module) continue;
        snapshot[moduleId] = moduleValue(prev, date, module);
        const entry = days[date] ?? { values: {}, updatedAt: Date.now() };
        days = {
          ...days,
          [date]: {
            values: { ...entry.values, [moduleId]: value },
            updatedAt: Date.now(),
          },
        };
        changed = true;
      }

      if (!changed) return prev;
      return {
        ...prev,
        days,
        restores: {
          ...prev.restores,
          [date]: { values: snapshot, createdAt: Date.now(), model: model || undefined },
        },
      };
    });
    notify('已回填 AI 润色内容，可随时还原原文', 'success');
  }

  function restorePolishOriginal(date: string) {
    setData((prev) => {
      const restore = prev.restores[date];
      if (!restore) return prev;
      let days = prev.days;

      for (const [moduleId, value] of Object.entries(restore.values)) {
        if (!prev.modules.some((m) => m.id === moduleId)) continue;
        const entry = days[date] ?? { values: {}, updatedAt: Date.now() };
        const nextValues = { ...entry.values };
        if (value === null) delete nextValues[moduleId];
        else nextValues[moduleId] = value;
        days = { ...days, [date]: { values: nextValues, updatedAt: Date.now() } };
      }

      const restores = { ...prev.restores };
      delete restores[date];
      return { ...prev, days, restores };
    });
    notify('已还原回填前的原文', 'success');
  }

  function dismissRestore(date: string) {
    setData((prev) => {
      if (!prev.restores[date]) return prev;
      const restores = { ...prev.restores };
      delete restores[date];
      return { ...prev, restores };
    });
  }

  function handlePolish() {
    if (!dayHasContent(data, selectedDate)) {
      notify('当前日期还没有可润色的内容', 'info');
      return;
    }
    if (!requireAI()) return;
    setDialog({ kind: 'polish', date: selectedDate });
  }

  async function copyDayText(text: string) {
    if (!text.trim()) {
      notify('这一天还没有可复制的内容', 'info');
      return;
    }
    const ok = await copyText(text);
    notify(ok ? '已复制当天日报内容' : '复制失败，请手动选择文本', ok ? 'success' : 'error');
  }

  function handleGenerateReport(type: ArchiveType, dates: string[]) {
    if (dates.length === 0) return;
    if (!hasRangeContent(data, dates)) {
      notify('所选日期内还没有日报内容', 'info');
      return;
    }
    if (!requireAI()) return;
    const sorted = [...dates].sort();
    setDialog({
      kind: 'generate',
      type,
      dates: sorted,
      start: sorted[0],
      end: sorted[sorted.length - 1],
      nonce: Date.now(),
    });
  }

  function createArchive(archive: Archive) {
    setData((prev) => ({ ...prev, archives: [archive, ...prev.archives] }));
  }

  function updateArchive(id: string, patch: Partial<Archive>) {
    setData((prev) => ({
      ...prev,
      archives: prev.archives.map((archive) =>
        archive.id === id ? { ...archive, ...patch } : archive,
      ),
    }));
  }

  function deleteArchive(id: string) {
    setData((prev) => ({
      ...prev,
      archives: prev.archives.filter((archive) => archive.id !== id),
    }));
  }

  function importData(next: AppData, mode: ImportMode) {
    setData(next);
    setDialog(null);
    const messages: Record<ImportMode, string> = {
      partial: '已按部分覆盖导入备份数据',
      append: '已补充导入备份数据',
      replace: '已用备份完全覆盖当前数据',
    };
    notify(messages[mode], 'success');
  }

  function handleSearchPick(result: SearchResult) {
    if (result.kind === 'day') {
      setSelectedDate(result.date);
      setDialog(null);
      return;
    }
    if (result.kind === 'shared') {
      setSelectedDate(result.date);
      setDialog(null);
      notify(`「${result.moduleTitle}」会在没有填写内容的日期自动带入`, 'info');
      return;
    }
    setDialog({ kind: 'archive', id: result.archive.id });
  }

  const activeArchive =
    dialog?.kind === 'archive' ? data.archives.find((archive) => archive.id === dialog.id) : undefined;

  return (
    <div className="app-shell">
      <TopBar
        ai={data.ai}
        onSearch={() => setDialog({ kind: 'search' })}
        onSettings={() => setDialog({ kind: 'settings' })}
        onData={() => setDialog({ kind: 'data' })}
      />

      <div className="app-body">
        <aside className="sidebar">
          <Calendar
            data={data}
            selectedDate={selectedDate}
            aiConfigured={aiReady}
            onSelectDate={setSelectedDate}
            onGenerateReport={handleGenerateReport}
          />
          <ArchiveSection
            archives={data.archives}
            onOpen={(id) => setDialog({ kind: 'archive', id })}
          />
        </aside>

        <main className="main">
          <DailyEditor
            data={data}
            date={selectedDate}
            saveState={saveState}
            savedAt={savedAt}
            onSelectDate={setSelectedDate}
            onChangeValue={changeValue}
            onTogglePin={togglePin}
            onManageModules={() => setDialog({ kind: 'modules' })}
            onPolish={handlePolish}
            onPreviewDay={() => setDialog({ kind: 'day-preview', date: selectedDate })}
            restoreAt={data.restores[selectedDate]?.createdAt ?? null}
            onRestorePolish={() => restorePolishOriginal(selectedDate)}
            onDismissRestore={() => dismissRestore(selectedDate)}
          />
        </main>
      </div>

      {dialog?.kind === 'search' && (
        <SearchDialog data={data} onPick={handleSearchPick} onClose={closeDialog} />
      )}

      {dialog?.kind === 'settings' && (
        <AISettingsDialog
          ai={data.ai}
          templates={data.templates}
          stylePrompt={data.stylePrompt}
          onSave={saveSettings}
          onClose={closeDialog}
        />
      )}

      {dialog?.kind === 'data' && (
        <DataDialog
          data={data}
          onImport={importData}
          onClose={closeDialog}
          notify={notify}
        />
      )}

      {dialog?.kind === 'modules' && (
        <ModuleManagerDialog
          modules={data.modules}
          onAdd={addModule}
          onRename={renameModule}
          onDelete={deleteModule}
          onReorder={reorderModules}
          onTogglePin={togglePin}
          onClose={closeDialog}
        />
      )}

      {dialog?.kind === 'day-preview' && (
        <DayPreviewDialog
          key={dialog.date}
          date={dialog.date}
          initialText={dayReportText(data, dialog.date)}
          model={data.restores[dialog.date]?.model ?? null}
          onCopy={copyDayText}
          onClose={closeDialog}
        />
      )}

      {dialog?.kind === 'polish' && (
        <PolishDialog
          key={dialog.date}
          date={dialog.date}
          ai={data.ai}
          prompt={buildPolishPrompt(data, dialog.date)}
          modules={data.modules}
          onBackfill={(values, model) => {
            backfillPolish(dialog.date, values, model);
            setDialog(null);
          }}
          onOpenSettings={() => setDialog({ kind: 'settings' })}
          onClose={closeDialog}
          notify={notify}
        />
      )}

      {dialog?.kind === 'generate' && (
        <GeneratorDialog
          key={dialog.nonce}
          type={dialog.type}
          dates={dialog.dates}
          start={dialog.start}
          end={dialog.end}
          data={data}
          ai={data.ai}
          onCreateArchive={createArchive}
          onUpdateArchive={updateArchive}
          onOpenSettings={() => setDialog({ kind: 'settings' })}
          onClose={closeDialog}
          notify={notify}
        />
      )}

      {activeArchive && (
        <ArchiveDialog
          key={activeArchive.id}
          archive={activeArchive}
          onUpdate={updateArchive}
          onDelete={deleteArchive}
          onClose={closeDialog}
          notify={notify}
        />
      )}

      <Toast toast={toast} />
    </div>
  );
}
