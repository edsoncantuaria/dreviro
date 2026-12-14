import { useEffect, useRef, useState, type ReactNode } from "react";
import { MorphIcon } from "morphicons/react";

export function Info({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="info-wrap">
      <button type="button" className="info-btn" aria-label={label} aria-expanded={open}
        onClick={() => setOpen((v) => !v)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg></button>
      {open && <span className="info-pop" role="note">{text}</span>}
    </span>
  );
}

export interface Option { value: string; label: string; flag?: string; code?: string }

export function Select({ value, options, onChange, label }: {
  value: string; options: Option[]; onChange: (v: string) => void; label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const current = options.find((o) => o.value === value);
  return (
    <div className={current?.flag ? "select select-flag" : "select"} ref={ref}>
      <button type="button" className="select-btn" aria-haspopup="listbox" aria-expanded={open}
        aria-label={current?.flag ? `${label}: ${current.code}, ${current.label}` : label} onClick={() => setOpen((v) => !v)}>
        {current?.flag
          ? <span className="select-flag-val"><img className="flag" src={current.flag} alt="" width="20" height="15" />{current.code}</span>
          : <span>{current?.label ?? value}</span>}<MorphIcon icon={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} size={16} strokeWidth={1.7} reducedMotion="user" aria-hidden="true" />
      </button>
      {open && (
        <ul className="select-list" role="listbox" aria-label={label}>
          {options.map((o) => (
            <li key={o.value}>
              <button type="button" role="option" aria-selected={o.value === value}
                className={o.value === value ? "select-opt selected" : "select-opt"}
                onClick={() => { onChange(o.value); setOpen(false); }}>
                {o.flag && <img className="flag" src={o.flag} alt="" width="20" height="15" />}{o.label}
                {o.flag && o.value === value && <svg className="select-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Modal({ heading, children, onClose, closeLabel }: {
  heading: string; children: ReactNode; onClose: () => void; closeLabel: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input, button")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={heading} ref={ref}>
        <div className="modal-head">
          <h2>{heading}</h2>
          <button type="button" className="icon-btn" aria-label={closeLabel} onClick={onClose}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export interface ToastMsg { id: number; kind: "ok" | "warn" | "err"; text: string; actionLabel?: string; action?: () => void }

export function Toasts({ items, onDismiss }: { items: ToastMsg[]; onDismiss?: (id: number) => void }) {
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} role="status">
          <span>{t.text}</span>
          {t.actionLabel && t.action && (
            <button type="button" className="toast-action"
              onClick={() => { t.action?.(); onDismiss?.(t.id); }}>{t.actionLabel}</button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Menu({ label, items }: {
  label: string; items: { label: string; onClick: () => void; danger?: boolean }[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <span className="menu-wrap" ref={ref}>
      <button type="button" className="btn btn-ghost menu-btn" aria-haspopup="menu"
        aria-expanded={open} aria-label={label} onClick={() => setOpen((v) => !v)}>…</button>
      {open && (
        <span className="menu-pop" role="menu">
          {items.map((item) => (
            <button key={item.label} type="button" role="menuitem"
              className={item.danger ? "danger" : ""}
              onClick={() => { setOpen(false); item.onClick(); }}>{item.label}</button>
          ))}
        </span>
      )}
    </span>
  );
}

export function Switch({ checked, onChange, label, yes, no }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; yes: string; no: string;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label}
      className={checked ? "switch on" : "switch"} onClick={() => onChange(!checked)}>
      <span className="switch-knob" aria-hidden="true" />
      <span className="switch-text">{checked ? yes : no}</span>
    </button>
  );
}

export function DatePicker({ value, onChange, label, months }: {
  value: string; onChange: (v: string) => void; label: string; months: string[];
}) {
  const [open, setOpen] = useState(false);
  const base = value ? new Date(`${value}T12:00:00`) : new Date();
  const [view, setView] = useState({ y: base.getFullYear(), m: base.getMonth() });
  const first = new Date(view.y, view.m, 1);
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: first.getDay() }, () => null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];
  const pick = (d: number) => {
    const mm = String(view.m + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    onChange(`${view.y}-${mm}-${dd}`);
    setOpen(false);
  };
  return (
    <div className="datepicker">
      <button type="button" className="input date-btn" aria-label={label} aria-expanded={open}
        onClick={() => setOpen((v) => !v)}>
        {value || "—"} <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>
      </button>
      {open && (
        <div className="calendar" role="dialog" aria-label={label}>
          <div className="calendar-head">
            <button type="button" className="icon-btn" aria-label="‹"
              onClick={() => setView((v) => ({ y: v.m === 0 ? v.y - 1 : v.y, m: (v.m + 11) % 12 }))}>‹</button>
            <strong>{months[view.m]} {view.y}</strong>
            <button type="button" className="icon-btn" aria-label="›"
              onClick={() => setView((v) => ({ y: v.m === 11 ? v.y + 1 : v.y, m: (v.m + 1) % 12 }))}>›</button>
          </div>
          <div className="calendar-grid">
            {cells.map((d, i) => d === null
              ? <span key={`e${i}`} />
              : <button key={d} type="button" className="calendar-day" onClick={() => pick(d)}>{d}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}

export function FileButton({ label, accept, onFile, fileName }: {
  label: string; accept: string; onFile: (f: File) => void; fileName?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="file-btn-wrap">
      <button type="button" className="btn btn-ghost file-btn" onClick={() => ref.current?.click()}>
        <span aria-hidden="true">⇪</span> {label}
      </button>
      {fileName && <span className="file-name">{fileName}</span>}
      <input ref={ref} type="file" accept={accept} className="visually-hidden" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return <span className="spinner" role="status" aria-label={label}><span className="spinner-ring" aria-hidden="true" />{label}</span>;
}
