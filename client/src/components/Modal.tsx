import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';
import { registerOpenModal } from '../utils/backHandler';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}

const WIDTHS = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Modal({ open, onClose, title, subtitle, maxWidth = 'md', children }: ModalProps) {
  const modalId = useId();

  useEffect(() => {
    if (!open) return;
    const unregister = registerOpenModal(modalId, onClose);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unregister();
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, modalId]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#11181C]/45 backdrop-blur-[2px] p-0 sm:p-4 no-print"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${WIDTHS[maxWidth]} bg-white rounded-t-2xl sm:rounded-2xl border border-[#E4E7E5] shadow-xl max-h-[92vh] flex flex-col overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E4E7E5]">
          <div>
            <h2 className="text-base font-semibold text-[#11181C]">{title}</h2>
            {subtitle && <p className="text-xs text-[#5B6561] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5B6561] hover:text-[#11181C] hover:bg-[#F1F3F2] transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
