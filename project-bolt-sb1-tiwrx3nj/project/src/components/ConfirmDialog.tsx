import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="glass-strong mx-4 w-full max-w-md rounded-2xl p-6 shadow-glow"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between">
          <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
          <button onClick={onCancel} className="btn-ghost -mr-2 -mt-2" aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <p className="mb-6 text-sm text-ink-300">{description}</p>
        <div className="flex justify-end gap-3">
          <button onClick={onCancel} className="btn-ghost border border-white/10">
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="inline-flex items-center justify-center rounded-xl bg-error-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-error-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-error-300"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useConfirm() {
  const [state, setState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }>({ open: false, title: '', description: '', onConfirm: () => {} });

  const confirm = (opts: {
    title: string;
    description: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }) => setState({ open: true, ...opts });

  const dialog = (
    <ConfirmDialog
      open={state.open}
      title={state.title}
      description={state.description}
      confirmLabel={state.confirmLabel}
      onConfirm={() => {
        state.onConfirm();
        setState((s) => ({ ...s, open: false }));
      }}
      onCancel={() => setState((s) => ({ ...s, open: false }))}
    />
  );

  return { confirm, dialog };
}
