import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive as ArchiveIcon,
  BookOpen,
  FileText,
  Loader2,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import type { AIConfig, AppData, Archive, ArchiveType } from '../types';
import { activeProvider, requestAI } from '../lib/ai';
import { reportSourceDays } from '../lib/content';
import { fmtMonthDay, rangeLabel } from '../lib/date';
import { buildReportPrompt, defaultReportTitle } from '../lib/prompts';
import { copyText, sanitizeOutput } from '../lib/text';
import { useRememberedHeight } from '../lib/useRememberedHeight';
import { useElapsedSeconds } from '../lib/useElapsedSeconds';
import { uid } from '../defaults';
import { Modal, ModalHead } from './Modal';
import type { ToastKind } from './Toast';

interface GeneratorDialogProps {
  type: ArchiveType;
  dates: string[];
  start: string;
  end: string;
  data: AppData;
  ai: AIConfig;
  onCreateArchive: (archive: Archive) => void;
  onUpdateArchive: (id: string, patch: Partial<Archive>) => void;
  onOpenSettings: () => void;
  onClose: () => void;
  notify: (message: string, kind?: ToastKind) => void;
}

export function GeneratorDialog({
  type,
  dates,
  start,
  end,
  data,
  ai,
  onCreateArchive,
  onUpdateArchive,
  onOpenSettings,
  onClose,
  notify,
}: GeneratorDialogProps) {
  const label = type === 'weekly' ? '周报' : '月报';
  const prompt = useMemo(() => buildReportPrompt(data, type, dates, start, end), []);
  const sourceDays = useMemo(() => reportSourceDays(data, dates), []);
  const initialTitle = useMemo(() => defaultReportTitle(type, start, end), []);
  const sortedDates = useMemo(() => [...dates].sort(), []);

  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [archived, setArchived] = useState(false);
  const hasTemplate = Boolean(
    (type === 'weekly' ? data.templates.weekly : data.templates.monthly).trim(),
  );
  const controllerRef = useRef<AbortController | null>(null);
  const archiveIdRef = useRef<string | null>(null);
  const contentRef = useRememberedHeight('daily-report:height:report');
  const elapsed = useElapsedSeconds(loading);

  function run() {
    if (!prompt) {
      setError('所选日期内没有可用的日报内容。');
      return;
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    const model = activeProvider(ai).model.trim();
    requestAI(ai, prompt, controller.signal)
      .then((text) => {
        if (controllerRef.current !== controller) return;
        const clean = sanitizeOutput(text);
        setContent(clean);
        setLoading(false);
        if (!archiveIdRef.current) {
          const id = uid();
          archiveIdRef.current = id;
          setArchived(true);
          onCreateArchive({
            id,
            type,
            title: title.trim() || initialTitle,
            start,
            end,
            content: clean,
            sourceDays,
            model,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          notify(`已生成${label}并归档`, 'success');
        } else {
          onUpdateArchive(archiveIdRef.current, { content: clean, model, updatedAt: Date.now() });
          notify(`已重新生成并更新归档${label}`, 'success');
        }
      })
      .catch((err) => {
        if (controllerRef.current !== controller || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : '生成失败');
        setLoading(false);
      });
  }

  useEffect(() => {
    run();
    return () => controllerRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeTitle(value: string) {
    setTitle(value);
    if (archiveIdRef.current) {
      onUpdateArchive(archiveIdRef.current, { title: value, updatedAt: Date.now() });
    }
  }

  function normalizeTitle() {
    if (!title.trim()) {
      setTitle(initialTitle);
      if (archiveIdRef.current) {
        onUpdateArchive(archiveIdRef.current, { title: initialTitle, updatedAt: Date.now() });
      }
    }
  }

  function changeContent(value: string) {
    setContent(value);
    if (archiveIdRef.current) {
      onUpdateArchive(archiveIdRef.current, { content: value, updatedAt: Date.now() });
    }
  }

  async function copy() {
    const ok = await copyText(`${title.trim() || initialTitle}\n\n${content}`);
    notify(ok ? '已复制到剪贴板' : '复制失败，请手动选择文本', ok ? 'success' : 'error');
  }

  return (
    <Modal onClose={onClose} width="48rem">
      <ModalHead
        title={`生成${label}`}
        subtitle={`${rangeLabel(start, end)} · 共 ${sourceDays} 天日报记录`}
        icon={<FileText size={17} />}
        onClose={onClose}
      />
      <div className="modal-body">
        {loading && (
          <div className="ai-loading">
            <Loader2 size={22} className="spin" />
            <p>AI 正在归纳 {sourceDays} 天的日报内容…</p>
            <span>已用时 {elapsed} 秒 · 生成完整{label}通常需要十几秒到半分钟。</span>
            <div className="date-chips">
              {sortedDates.slice(0, 12).map((date) => (
                <span key={date} className="date-chip">
                  {fmtMonthDay(date)}
                </span>
              ))}
              {sortedDates.length > 12 && <span className="date-chip">+{sortedDates.length - 12}</span>}
            </div>
          </div>
        )}

        {!loading && error && (
          <div className="ai-error">
            <AlertCircle size={18} />
            <div>
              <strong>生成失败</strong>
              <p>{error}</p>
              <p className="ai-error-hint">可以检查 AI 配置后重试，已选日期不会丢失。</p>
              <div className="ai-error-actions">
                <button type="button" className="btn btn-ghost" onClick={onOpenSettings}>
                  <Settings2 size={14} />
                  打开 AI 设置
                </button>
                <button type="button" className="btn btn-primary" onClick={run}>
                  重试
                </button>
              </div>
            </div>
          </div>
        )}

        {!loading && !error && (
          <>
            {archived && (
              <div className="archived-note">
                <ArchiveIcon size={14} />
                已自动归档到「归档」，下方修改会同步保存。
              </div>
            )}
            <p className={`template-status ${hasTemplate ? 'is-on' : ''}`}>
              <BookOpen size={13} />
              {hasTemplate
                ? `已应用「${label}格式样例」`
                : `未设置${label}格式样例，当前按默认结构生成`}
            </p>
            <div className="field">
              <label>报告标题</label>
              <input
                className="input"
                value={title}
                onChange={(e) => changeTitle(e.target.value)}
                onBlur={normalizeTitle}
              />
            </div>
            <div className="field">
              <label>报告内容</label>
              <textarea
                ref={contentRef}
                className="input result-area report-area"
                value={content}
                onChange={(e) => changeContent(e.target.value)}
                spellCheck={false}
              />
            </div>
            <p className="char-count">{content.length} 字</p>
          </>
        )}
      </div>
      <div className="modal-foot split">
        <div>
          {!loading && (
            <button type="button" className="btn btn-ghost" onClick={run}>
              <RefreshCw size={14} />
              重新生成
            </button>
          )}
        </div>
        <div className="foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
          <button type="button" className="btn btn-primary" onClick={copy} disabled={loading || !content}>
            复制{label}
          </button>
        </div>
      </div>
    </Modal>
  );
}
