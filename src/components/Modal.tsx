import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  children: ReactNode;
  onClose: () => void;
  width?: string;
  className?: string;
}

export function Modal({ children, onClose, width = '42rem', className = '' }: ModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return createPortal(
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal ${className}`} style={{ maxWidth: width }} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ModalHead({
  title,
  subtitle,
  meta,
  onClose,
  icon,
}: {
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  onClose: () => void;
  icon?: ReactNode;
}) {
  return (
    <div className="modal-head">
      <div className="modal-heading">
        {icon && <span className="modal-icon">{icon}</span>}
        <div>
          <div className="modal-title-row">
            <h2>{title}</h2>
            {meta}
          </div>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      <button type="button" className="icon-btn" aria-label="关闭" onClick={onClose}>
        <X size={16} />
      </button>
    </div>
  );
}
