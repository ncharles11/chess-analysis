import { useEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  /** Accessible name of the dialog. */
  readonly title: string;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Liquid Glass modal on the native <dialog>: `showModal()` gives the focus trap, the inert
 * background and Escape-to-close for free. Clicking the backdrop closes it too.
 */
export function Modal({ open, onClose, title, children, className = '' }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // Without showModal (old engines, jsdom) the dialog still opens, just not modally.
    const modal = typeof dialog.showModal === 'function';
    if (open && !dialog.open) {
      if (modal) dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    if (!open && dialog.open) {
      if (modal) dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`glass m-auto w-[min(28rem,calc(100vw-2rem))] p-0 text-ink-100 backdrop:bg-black/60 backdrop:backdrop-blur-sm ${className}`}
    >
      {open && (
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button type="button" className="btn-ghost" onClick={onClose} aria-label="Close">
              ✕
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
