import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { GripVertical, Pin, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { ModuleDef } from '../types';
import { Modal, ModalHead } from './Modal';

interface ModuleManagerDialogProps {
  modules: ModuleDef[];
  onAdd: (title: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, toIndex: number) => void;
  onTogglePin: (id: string) => void;
  onClose: () => void;
}

interface DragView {
  id: string;
  originalIndex: number;
  targetIndex: number;
  deltaY: number;
  slot: number;
}

interface PendingDrag {
  id: string;
  index: number;
  count: number;
  pointerId: number;
  startX: number;
  startY: number;
  rowHeight: number;
  rowTop: number;
  firstCenter: number;
  slot: number;
  isTouch: boolean;
  active: boolean;
  targetIndex: number;
  timer: number;
}

const LONG_PRESS_MS = 260;
const TOUCH_CANCEL_PX = 10;
const MOUSE_DRAG_PX = 4;

export function ModuleManagerDialog({
  modules,
  onAdd,
  onRename,
  onDelete,
  onReorder,
  onTogglePin,
  onClose,
}: ModuleManagerDialogProps) {
  const [newTitle, setNewTitle] = useState('');
  const [drag, setDrag] = useState<DragView | null>(null);
  const pendingRef = useRef<PendingDrag | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | undefined>(undefined);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    const onClickCapture = (e: MouseEvent) => {
      if (!suppressClickRef.current) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onContextMenu = (e: MouseEvent) => {
      if (pendingRef.current) e.preventDefault();
    };
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      document.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
      cleanupRef.current?.();
      window.clearTimeout(suppressTimerRef.current);
    };
  }, []);

  function onRowPointerDown(e: ReactPointerEvent<HTMLDivElement>, module: ModuleDef, index: number) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    if (modules.length < 2) return;
    const rowEl = rowRefs.current.get(module.id);
    if (!rowEl) return;

    const isTouch = e.pointerType === 'touch';
    const fromGrip = Boolean(target.closest('.manage-grip'));
    if (!isTouch && !fromGrip && target.closest('input')) return;

    if (pendingRef.current) {
      if (pendingRef.current.pointerId === e.pointerId) return;
      cleanupRef.current?.();
      setDrag(null);
    }

    const rows = modules.map((m) => rowRefs.current.get(m.id)?.getBoundingClientRect());
    const rowRect = rows[index];
    if (!rowRect) return;
    const tops = rows.map((rect) => rect?.top ?? rowRect.top);
    const slot = tops.length > 1 && tops[1] > tops[0] ? tops[1] - tops[0] : rowRect.height + 8;

    const pending: PendingDrag = {
      id: module.id,
      index,
      count: modules.length,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      rowHeight: rowRect.height,
      rowTop: rowRect.top,
      firstCenter: tops[0] + (rows[0]?.height ?? rowRect.height) / 2,
      slot,
      isTouch,
      active: false,
      targetIndex: index,
      timer: 0,
    };

    try {
      rowEl.setPointerCapture(e.pointerId);
    } catch {
      // capture is best-effort; window listeners still handle in-viewport drags
    }

    const cleanup = () => {
      window.clearTimeout(pending.timer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('blur', onBlur);
      rowEl.removeEventListener('lostpointercapture', onLostCapture);
      try {
        if (rowEl.hasPointerCapture(pending.pointerId)) rowEl.releasePointerCapture(pending.pointerId);
      } catch {
        // ignore
      }
      if (pendingRef.current === pending) pendingRef.current = null;
      if (cleanupRef.current === cleanup) cleanupRef.current = null;
    };

    const activate = () => {
      if (pending.active) return;
      pending.active = true;
      window.clearTimeout(pending.timer);
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      window.getSelection()?.removeAllRanges();
      if (pending.isTouch) navigator.vibrate?.(10);
      setDrag({
        id: pending.id,
        originalIndex: pending.index,
        targetIndex: pending.index,
        deltaY: 0,
        slot: pending.slot,
      });
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pending.pointerId) return;
      if (!pending.active) {
        const maxDelta = Math.max(
          Math.abs(ev.clientX - pending.startX),
          Math.abs(ev.clientY - pending.startY),
        );
        if (pending.isTouch) {
          if (maxDelta > TOUCH_CANCEL_PX) cleanup();
          return;
        }
        if (maxDelta <= MOUSE_DRAG_PX) return;
        activate();
      }
      ev.preventDefault();
      const deltaY = ev.clientY - pending.startY;
      const center = pending.rowTop + pending.rowHeight / 2 + deltaY;
      const raw = Math.round((center - pending.firstCenter) / pending.slot);
      const targetIndex = Math.max(0, Math.min(pending.count - 1, raw));
      pending.targetIndex = targetIndex;
      setDrag({
        id: pending.id,
        originalIndex: pending.index,
        targetIndex,
        deltaY,
        slot: pending.slot,
      });
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pending.pointerId) return;
      const wasActive = pending.active;
      const targetIndex = pending.targetIndex;
      cleanup();
      if (!wasActive) return;
      suppressClickRef.current = true;
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 80);
      setDrag(null);
      if (targetIndex !== pending.index) onReorder(pending.id, targetIndex);
    };

    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pending.pointerId) return;
      const wasActive = pending.active;
      cleanup();
      if (wasActive) setDrag(null);
    };

    const onLostCapture = (ev: PointerEvent) => {
      if (ev.pointerId !== pending.pointerId) return;
      const wasActive = pending.active;
      cleanup();
      if (wasActive) setDrag(null);
    };

    const onTouchMove = (ev: TouchEvent) => {
      if (pending.active) ev.preventDefault();
    };

    const onBlur = () => {
      const wasActive = pending.active;
      cleanup();
      if (wasActive) setDrag(null);
    };

    pendingRef.current = pending;
    cleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('blur', onBlur);
    rowEl.addEventListener('lostpointercapture', onLostCapture);

    if (fromGrip) {
      e.preventDefault();
      activate();
    } else if (isTouch) {
      pending.timer = window.setTimeout(() => {
        if (pendingRef.current !== pending) return;
        activate();
      }, LONG_PRESS_MS);
    }
  }

  function add() {
    const title = newTitle.trim();
    if (!title) return;
    onAdd(title);
    setNewTitle('');
  }

  function remove(module: ModuleDef) {
    if (
      window.confirm(
        `删除模块「${module.title}」？\n该模块在所有日期里的内容都会被移除，且无法撤销。`,
      )
    ) {
      onDelete(module.id);
    }
  }

  return (
    <Modal onClose={onClose} width="38rem">
      <ModalHead
        title="管理模块"
        subtitle="模块会显示在每一天；开启自动带入后，没有填写过的日期会沿用之前最近一次的内容，也可以按日期单独修改。"
        icon={<SlidersHorizontal size={17} />}
        onClose={onClose}
      />
      <div className="modal-body">
        <div className={`manage-list ${drag ? 'is-sorting' : ''}`}>
          {modules.map((module, index) => {
            const isDragged = drag?.id === module.id;
            let shift = 0;
            if (drag && !isDragged && drag.originalIndex !== drag.targetIndex) {
              if (
                drag.originalIndex < drag.targetIndex &&
                index > drag.originalIndex &&
                index <= drag.targetIndex
              ) {
                shift = -drag.slot;
              } else if (
                drag.originalIndex > drag.targetIndex &&
                index >= drag.targetIndex &&
                index < drag.originalIndex
              ) {
                shift = drag.slot;
              }
            }
            const displayIndex = isDragged
              ? drag.targetIndex
              : index + (shift < 0 ? -1 : shift > 0 ? 1 : 0);
            const style: CSSProperties | undefined = isDragged
              ? { transform: `translateY(${drag.deltaY}px)`, zIndex: 2 }
              : shift
                ? { transform: `translateY(${shift}px)` }
                : undefined;

            return (
              <div
                className={`manage-row ${isDragged ? 'is-dragging' : ''} ${
                  drag && !isDragged ? 'is-shifting' : ''
                }`}
                key={module.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(module.id, el);
                  else rowRefs.current.delete(module.id);
                }}
                style={style}
                onPointerDown={(e) => onRowPointerDown(e, module, index)}
              >
                <span className="manage-index">{displayIndex + 1}</span>
                <input
                  className="input manage-title-input"
                  value={module.title}
                  onChange={(e) => onRename(module.id, e.target.value)}
                  onBlur={() => {
                    if (!module.title.trim()) onRename(module.id, '未命名模块');
                  }}
                  aria-label={`模块名称 ${displayIndex + 1}`}
                />
                <button
                  type="button"
                  className={`icon-btn ${module.pinned ? 'is-active' : ''}`}
                  title={
                    module.pinned
                      ? '关闭自动带入：各日期内容互不影响'
                      : '开启自动带入：没有内容的日期显示之前最近一次填写的内容'
                  }
                  onClick={() => onTogglePin(module.id)}
                >
                  <Pin size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn is-danger"
                  title="删除模块"
                  onClick={() => remove(module)}
                >
                  <Trash2 size={14} />
                </button>
                <span className="manage-grip" title="拖动排序">
                  <GripVertical size={15} />
                </span>
              </div>
            );
          })}
          {modules.length === 0 && <p className="hint">还没有模块，先在下方添加一个。</p>}
        </div>

        <div className="manage-add">
          <input
            className="input"
            value={newTitle}
            placeholder="新模块名称，如：本周计划"
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add();
            }}
          />
          <button type="button" className="btn btn-primary" disabled={!newTitle.trim()} onClick={add}>
            <Plus size={14} />
            添加
          </button>
        </div>

        <p className="hint">
          拖动右侧手柄调整顺序，触屏也可长按模块拖动。自动带入适合「本周计划」「常用信息」这类基本不变的内容；每个日期仍可单独修改。删除模块不可撤销。
        </p>
      </div>
      <div className="modal-foot">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          完成
        </button>
      </div>
    </Modal>
  );
}
