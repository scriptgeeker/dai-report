import { useRef, useState } from 'react';
import { Database, Download, Upload } from 'lucide-react';
import type { AppData } from '../types';
import {
  applyImport,
  backupFileName,
  parseBackup,
  planImport,
  serializeBackup,
  type BackupPreview,
  type ImportMode,
  type ImportPlan,
} from '../lib/backup';
import { Modal, ModalHead } from './Modal';
import type { ToastKind } from './Toast';

interface DataDialogProps {
  data: AppData;
  onImport: (data: AppData, mode: ImportMode) => void;
  onClose: () => void;
  notify: (message: string, kind?: ToastKind) => void;
}

type PendingImport = BackupPreview & { fileName: string };

const IMPORT_MODES: { id: ImportMode; name: string; desc: string }[] = [
  {
    id: 'partial',
    name: '部分覆盖',
    desc: '只替换备份里出现的日期和归档，当前其余记录保留；AI 设置与模板不变。',
  },
  {
    id: 'append',
    name: '仅补充',
    desc: '只补当前缺少的日期、模块和归档，已有内容不被覆盖；AI 设置与模板不变。',
  },
  {
    id: 'replace',
    name: '完全覆盖',
    desc: '完全以备份为准替换当前全部数据，包括 AI 设置、模板与风格提示词。',
  },
];

function describePlan(mode: ImportMode, plan: ImportPlan, pending: BackupPreview): string {
  if (mode === 'replace') {
    return `导入后共 ${pending.days} 天记录 · ${pending.modules} 个模块 · ${pending.archives} 篇归档，当前数据全部被替换。`;
  }

  const parts: string[] = [];
  if (mode === 'partial') {
    if (plan.overwritten) parts.push(`覆盖 ${plan.overwritten} 天同日记录`);
    if (plan.added) parts.push(`新增 ${plan.added} 天`);
    if (plan.kept) parts.push(`保留当前其余 ${plan.kept} 天`);
    if (plan.addedModules) parts.push(`补充 ${plan.addedModules} 个模块`);
    if (plan.replacedArchives) parts.push(`覆盖 ${plan.replacedArchives} 篇归档`);
    if (plan.addedArchives) parts.push(`新增 ${plan.addedArchives} 篇归档`);
    return parts.length ? `${parts.join('，')}。` : '不会改动当前数据。';
  }

  if (plan.added) parts.push(`新增 ${plan.added} 天`);
  if (plan.addedModules) parts.push(`补充 ${plan.addedModules} 个模块`);
  if (plan.addedArchives) parts.push(`新增 ${plan.addedArchives} 篇归档`);
  if (!parts.length) return '没有可补充的新内容，当前数据保持不变。';
  if (plan.kept) parts.push(`当前 ${plan.kept} 天记录保持不变`);
  return `${parts.join('，')}。`;
}

export function DataDialog({ data, onImport, onClose, notify }: DataDialogProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [mode, setMode] = useState<ImportMode>('partial');
  const [error, setError] = useState('');

  function exportData() {
    const blob = new Blob([serializeBackup(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = backupFileName();
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('已导出备份文件', 'success');
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      const preview = parseBackup(await file.text());
      setPending({ ...preview, fileName: file.name });
      setMode('partial');
    } catch (err) {
      setPending(null);
      setError(err instanceof Error ? err.message : '读取备份文件失败');
    }
  }

  function confirmImport() {
    if (!pending) return;
    const next = applyImport(data, pending.data, mode);
    setPending(null);
    onImport(next, mode);
  }

  const plan = pending ? planImport(data, pending.data, mode) : null;

  return (
    <Modal onClose={onClose} width="36rem">
      <ModalHead
        title="数据备份"
        subtitle="把全部数据导出为 JSON 文件，或从备份文件恢复。"
        icon={<Database size={17} />}
        onClose={onClose}
      />
      <div className="modal-body">
        <section className="data-section">
          <div className="data-section-text">
            <h3>导出数据</h3>
            <p>把日报记录、模块、周报月报归档、模板和 AI 设置保存为一个 JSON 文件。</p>
            <p className="hint">备份文件包含 AI 服务商配置与密钥，请妥善保管。</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={exportData}>
            <Download size={14} />
            导出备份
          </button>
        </section>

        <section className="data-section">
          <div className="data-section-text">
            <h3>导入数据</h3>
            <p>选择之前导出的备份文件，再决定用哪种方式导入。</p>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void pickFile(file);
            }}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={14} />
            选择备份文件
          </button>
        </section>

        {pending && plan && (
          <div className="import-card">
            <div className="import-card-head">
              <strong>{pending.fileName}</strong>
              <span>
                含 {pending.days} 天记录 · {pending.modules} 个模块 · {pending.archives} 篇归档
              </span>
            </div>
            <div className="import-modes" role="radiogroup" aria-label="导入方式">
              {IMPORT_MODES.map((item) => {
                const active = mode === item.id;
                return (
                  <label key={item.id} className={`import-mode ${active ? 'is-active' : ''}`}>
                    <input
                      type="radio"
                      name="import-mode"
                      value={item.id}
                      checked={active}
                      onChange={() => setMode(item.id)}
                    />
                    <span className="import-mode-body">
                      <span className="import-mode-name">{item.name}</span>
                      <span className="import-mode-desc">{item.desc}</span>
                      {active && (
                        <span className="import-mode-plan">{describePlan(item.id, plan, pending)}</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
            {mode === 'replace' && (
              <p className="import-warning">完全覆盖会替换当前全部数据，且无法撤销。</p>
            )}
            <div className="import-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setPending(null)}>
                取消
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmImport}>
                开始导入
              </button>
            </div>
          </div>
        )}

        {error && <p className="data-error">{error}</p>}
      </div>
      <div className="modal-foot">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          关闭
        </button>
      </div>
    </Modal>
  );
}
