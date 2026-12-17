import { useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import type { Archive } from '../types';
import { fmtDateTime, rangeLabel } from '../lib/date';
import { copyText } from '../lib/text';
import { useRememberedHeight } from '../lib/useRememberedHeight';
import { Modal, ModalHead } from './Modal';
import type { ToastKind } from './Toast';

interface ArchiveDialogProps {
  archive: Archive;
  onUpdate: (id: string, patch: Partial<Archive>) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  notify: (message: string, kind?: ToastKind) => void;
}

export function ArchiveDialog({ archive, onUpdate, onDelete, onClose, notify }: ArchiveDialogProps) {
  const [title, setTitle] = useState(archive.title);
  const [content, setContent] = useState(archive.content);
  const contentRef = useRememberedHeight('daily-report:height:report');
  const label = archive.type === 'weekly' ? '周报' : '月报';

  function changeTitle(value: string) {
    setTitle(value);
    onUpdate(archive.id, { title: value, updatedAt: Date.now() });
  }

  function normalizeTitle() {
    if (!title.trim()) {
      const fallback = `${label} · ${rangeLabel(archive.start, archive.end)}`;
      setTitle(fallback);
      onUpdate(archive.id, { title: fallback, updatedAt: Date.now() });
    }
  }

  function changeContent(value: string) {
    setContent(value);
    onUpdate(archive.id, { content: value, updatedAt: Date.now() });
  }

  async function copy() {
    const ok = await copyText(`${title.trim() || label}\n\n${content}`);
    notify(ok ? '已复制到剪贴板' : '复制失败，请手动选择文本', ok ? 'success' : 'error');
  }

  function remove() {
    if (window.confirm(`删除这份${label}？\n「${archive.title}」删除后无法恢复。`)) {
      onDelete(archive.id);
      onClose();
      notify('已删除归档', 'info');
    }
  }

  return (
    <Modal onClose={onClose} width="48rem">
      <ModalHead
        title={`${label}归档`}
        subtitle={`${rangeLabel(archive.start, archive.end)} · ${archive.sourceDays} 天日报 · 归档于 ${fmtDateTime(
          archive.createdAt,
        )}`}
        meta={
          archive.model && (
            <span className="modal-meta" title="生成该归档的模型">
              {archive.model}
            </span>
          )
        }
        icon={<span className={`tag-dot ${archive.type}`} />}
        onClose={onClose}
      />
      <div className="modal-body">
        <div className="archived-note quiet">修改会自动保存到归档。</div>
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
      </div>
      <div className="modal-foot split">
        <button type="button" className="btn btn-danger-ghost" onClick={remove}>
          <Trash2 size={14} />
          删除归档
        </button>
        <div className="foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
          <button type="button" className="btn btn-primary" onClick={copy} disabled={!content}>
            <Copy size={14} />
            复制{label}
          </button>
        </div>
      </div>
    </Modal>
  );
}
