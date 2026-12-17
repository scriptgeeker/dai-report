import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CornerDownLeft, Copy, Loader2, RefreshCw, Sparkles, Settings2 } from 'lucide-react';
import type { AIConfig, AIRequest, ModuleDef } from '../types';
import { activeProvider, requestAI } from '../lib/ai';
import { sectionsFromPolished } from '../lib/content';
import { fmtFull } from '../lib/date';
import { copyText, sanitizeOutput } from '../lib/text';
import { useRememberedHeight } from '../lib/useRememberedHeight';
import { useElapsedSeconds } from '../lib/useElapsedSeconds';
import { Modal, ModalHead } from './Modal';
import type { ToastKind } from './Toast';

interface PolishDialogProps {
  date: string;
  ai: AIConfig;
  prompt: AIRequest | null;
  modules: ModuleDef[];
  onBackfill: (values: Record<string, string>, model: string) => void;
  onOpenSettings: () => void;
  onClose: () => void;
  notify: (message: string, kind?: ToastKind) => void;
}

const polishedCache = new Map<string, string>();

function cacheKey(date: string, ai: AIConfig, prompt: AIRequest | null): string {
  if (!prompt) return '';
  const provider = activeProvider(ai);
  return [date, provider.id, provider.baseUrl.trim(), provider.model.trim(), prompt.system, prompt.user].join(
    '\u0000',
  );
}

function cachePolish(key: string, text: string) {
  if (polishedCache.size >= 30) {
    const oldest = polishedCache.keys().next().value;
    if (oldest !== undefined) polishedCache.delete(oldest);
  }
  polishedCache.set(key, text);
}

export function PolishDialog({
  date,
  ai,
  prompt,
  modules,
  onBackfill,
  onOpenSettings,
  onClose,
  notify,
}: PolishDialogProps) {
  const [result, setResult] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const resultRef = useRememberedHeight('daily-report:height:polish');
  const elapsed = useElapsedSeconds(loading);

  function run(force = false) {
    if (!prompt) {
      setError('当前日期还没有可润色的内容。');
      return;
    }
    const key = cacheKey(date, ai, prompt);
    if (!force) {
      const cached = polishedCache.get(key);
      if (cached) {
        controllerRef.current?.abort();
        controllerRef.current = null;
        setResult(cached);
        setError(null);
        setLoading(false);
        return;
      }
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    requestAI(ai, prompt, controller.signal)
      .then((text) => {
        if (controllerRef.current !== controller) return;
        const clean = sanitizeOutput(text);
        cachePolish(key, clean);
        setResult(clean);
        setLoading(false);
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

  async function copy() {
    const ok = await copyText(result);
    notify(ok ? '已复制到剪贴板' : '复制失败，请手动选择文本', ok ? 'success' : 'error');
  }

  function backfill() {
    const values = sectionsFromPolished(result, modules);
    if (!values) {
      notify('未能从结果中识别出模块标题，无法自动回填；可手动复制使用', 'error');
      return;
    }
    onBackfill(values, activeProvider(ai).model.trim());
  }

  return (
    <Modal onClose={onClose} width="46rem">
      <ModalHead
        title="AI 润色"
        subtitle={`${fmtFull(date)} · 参考最近三天的记录润色当天内容`}
        icon={<Sparkles size={17} />}
        onClose={onClose}
      />
      <div className="modal-body">
        {loading && (
          <div className="ai-loading">
            <Loader2 size={22} className="spin" />
            <p>正在润色日报，请稍候…</p>
            <span>已用时 {elapsed} 秒 · 通常需要几秒到半分钟，取决于所选模型。</span>
          </div>
        )}

        {!loading && error && (
          <div className="ai-error">
            <AlertCircle size={18} />
            <div>
              <strong>生成失败</strong>
              <p>{error}</p>
              <p className="ai-error-hint">
                可以检查 API Key、模型名称，或更换支持浏览器调用的服务商。
              </p>
              <div className="ai-error-actions">
                <button type="button" className="btn btn-ghost" onClick={onOpenSettings}>
                  <Settings2 size={14} />
                  打开 AI 设置
                </button>
                <button type="button" className="btn btn-primary" onClick={() => run(true)}>
                  重试
                </button>
              </div>
            </div>
          </div>
        )}

        {!loading && !error && (
          <>
            <p className="result-hint">
              结果可以直接编辑；回填会写回当天各模块，回填前的原文会保留，可随时还原。
            </p>
            <textarea
              ref={resultRef}
              className="input result-area"
              value={result}
              onChange={(e) => setResult(e.target.value)}
              spellCheck={false}
            />
            <p className="char-count">{result.length} 字</p>
          </>
        )}
      </div>
      <div className="modal-foot split">
        <div>
          {!loading && (
            <button type="button" className="btn btn-ghost" onClick={() => run(true)}>
              <RefreshCw size={14} />
              重新生成
            </button>
          )}
        </div>
        <div className="foot-actions">
          <button type="button" className="btn btn-ghost" onClick={copy} disabled={loading || !result}>
            <Copy size={14} />
            复制结果
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={backfill}
            disabled={loading || !result.trim()}
          >
            <CornerDownLeft size={14} />
            回填到日报
          </button>
        </div>
      </div>
    </Modal>
  );
}
