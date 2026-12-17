import { useState } from 'react';
import { Copy, FileText, Sparkles } from 'lucide-react';
import { fmtFull } from '../lib/date';
import { useRememberedHeight } from '../lib/useRememberedHeight';
import { Modal, ModalHead } from './Modal';

interface DayPreviewDialogProps {
  date: string;
  initialText: string;
  model?: string | null;
  onCopy: (text: string) => void;
  onClose: () => void;
}

export function DayPreviewDialog({
  date,
  initialText,
  model,
  onCopy,
  onClose,
}: DayPreviewDialogProps) {
  const [text, setText] = useState(initialText);
  const areaRef = useRememberedHeight('daily-report:height:preview');

  return (
    <Modal onClose={onClose} width="42rem">
      <ModalHead
        title="预览与复制"
        subtitle={`${fmtFull(date)} · 可直接修改，复制的内容不会写回日报`}
        meta={
          model && (
            <span className="modal-meta" title="润色使用的模型">
              <Sparkles size={11} />
              {model}
            </span>
          )
        }
        icon={<FileText size={17} />}
        onClose={onClose}
      />
      <div className="modal-body">
        {initialText ? (
          <textarea
            ref={areaRef}
            className="input day-preview-area"
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            autoFocus
          />
        ) : (
          <div className="search-empty">
            <p>这一天还没有可预览的内容。</p>
            <p className="search-tip">关闭后回到编辑区填写即可。</p>
          </div>
        )}
      </div>
      <div className="modal-foot">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          关闭
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onCopy(text)}
          disabled={!text.trim()}
        >
          <Copy size={14} />
          复制内容
        </button>
      </div>
    </Modal>
  );
}
