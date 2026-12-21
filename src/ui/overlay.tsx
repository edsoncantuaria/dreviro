import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "../icons";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useDialogFocus(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>("[data-autofocus]") ?? ref.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
      if (e.key !== "Tab" || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const firstEl = items[0]!;
      const lastEl = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); previous?.focus(); };
  }, []);
  return ref;
}

export function Modal({ heading, children, onClose, closeLabel, side = false, alert = false }: {
  heading: string; children: ReactNode; onClose: () => void; closeLabel: string; side?: boolean; alert?: boolean;
}) {
  const ref = useDialogFocus(onClose);
  const titleId = useId();
  return (
    <div className={side ? "scrim scrim-side" : "scrim"} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={side ? "dialog drawer" : "dialog"} role={alert ? "alertdialog" : "dialog"}
        aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <div className="dialog-head">
          <h2 id={titleId}>{heading}</h2>
          <button type="button" className="icon-btn" aria-label={closeLabel} onClick={onClose}><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ heading, body, confirmLabel, cancelLabel, closeLabel, danger = false, onConfirm, onCancel }: {
  heading: string; body: string; confirmLabel: string; cancelLabel: string; closeLabel: string;
  danger?: boolean; onConfirm: () => void | Promise<void>; onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal heading={heading} onClose={onCancel} closeLabel={closeLabel} alert>
      <p className={danger ? "confirm-body danger-note" : "confirm-body"}>{body}</p>
      <div className="dialog-actions">
        <button type="button" className="btn btn-quiet" data-autofocus onClick={onCancel}>{cancelLabel}</button>
        <button type="button" className={danger ? "btn btn-danger" : "btn btn-primary"} disabled={busy}
          onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

export interface ToastMsg { id: number; kind: "ok" | "warn" | "err"; text: string; actionLabel?: string; action?: () => void }

export function Toasts({ items, onDismiss, closeLabel }: { items: ToastMsg[]; onDismiss: (id: number) => void; closeLabel: string }) {
  return (
    <div className="toasts" role="region" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <Icon name={t.kind === "ok" ? "check-circle-2" : t.kind === "warn" ? "alert-triangle" : "x-circle"} />
          <span className="toast-text">{t.text}</span>
          {t.actionLabel && t.action && (
            <button type="button" className="toast-action" onClick={() => { t.action?.(); onDismiss(t.id); }}>{t.actionLabel}</button>
          )}
          <button type="button" className="toast-x" aria-label={closeLabel} onClick={() => onDismiss(t.id)}><Icon name="x" size={14} /></button>
        </div>
      ))}
    </div>
  );
}

export function Tip({ text, children }: { text: string; children: ReactNode }) {
  const id = useId();
  return (
    <span className="tip" aria-describedby={id}>
      {children}
      <span className="tip-bubble" role="tooltip" id={id}>{text}</span>
    </span>
  );
}

export function Hint({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="hint">
      <button type="button" className="icon-btn icon-btn-sm" aria-label={label} aria-expanded={open}
        onClick={() => setOpen((v) => !v)} onBlur={() => setOpen(false)}><Icon name="info" size={14} /></button>
      {open && <span className="hint-pop" role="note">{text}</span>}
    </span>
  );
}
