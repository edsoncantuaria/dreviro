import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "../icons";

export function Field({ label, children, hint, error, control = false }: {
  label: string; children: ReactNode; hint?: string; error?: string; control?: boolean;
}) {
  const body = (
    <>
      <span className="field-label">{label}</span>
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error" role="alert">{error}</span>}
    </>
  );
  return control ? <label className="field">{body}</label> : <div className="field">{body}</div>;
}

export interface Option { value: string; label: string; flag?: string; code?: string }

export function Combobox({ value, options, onChange, label, searchable = false, searchLabel, compact = false }: {
  value: string; options: Option[]; onChange: (v: string) => void; label: string;
  searchable?: boolean; searchLabel?: string; compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const listId = useId();
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);
  const current = options.find((o) => o.value === value);
  const shown = options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  const onKey = (e: React.KeyboardEvent) => {
    const nodes = [...(ref.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const i = nodes.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); ref.current?.querySelector<HTMLElement>(".combo-btn")?.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); if (!open) setOpen(true); else nodes[Math.min(i + 1, nodes.length - 1)]?.focus(); }
    else if (e.key === "ArrowUp" && open) { e.preventDefault(); nodes[Math.max(i - 1, 0)]?.focus(); }
  };
  return (
    <div className={compact ? "combo combo-compact" : "combo"} ref={ref} onKeyDown={onKey}>
      <button type="button" className="combo-btn" role="combobox" aria-haspopup="listbox" aria-expanded={open}
        aria-controls={listId} aria-label={current?.flag ? `${label}: ${current.label}` : undefined}
        onClick={() => { setOpen((v) => !v); setQuery(""); }}>
        {current?.flag
          ? <span className="combo-val"><img className="flag" src={current.flag} alt="" width="20" height="15" />{current.code}</span>
          : <span className="combo-val">{current?.label ?? value}</span>}
        <Icon name={open ? "chevron-up" : "chevron-down"} size={16} />
      </button>
      {open && (
        <div className="combo-pop">
          {searchable && (
            <input className="input combo-search" type="search" autoFocus aria-label={searchLabel ?? label}
              placeholder={searchLabel} value={query} onChange={(e) => setQuery(e.target.value)} />
          )}
          <ul role="listbox" id={listId} aria-label={label}>
            {shown.map((o) => (
              <li key={o.value} role="presentation">
                <button type="button" role="option" aria-selected={o.value === value}
                  className={o.value === value ? "combo-opt selected" : "combo-opt"}
                  onClick={() => { onChange(o.value); setOpen(false); }}>
                  {o.flag && <img className="flag" src={o.flag} alt="" width="20" height="15" />}
                  <span>{o.label}</span>
                  {o.value === value && <Icon name="check" size={14} />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function Segmented({ value, options, onChange, label }: {
  value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value}
          className={o.value === value ? "seg on" : "seg"} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Check({ checked, onChange, label, partial = false, disabled = false }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; partial?: boolean; disabled?: boolean;
}) {
  return (
    <button type="button" role="checkbox" aria-checked={partial ? "mixed" : checked} aria-label={label} disabled={disabled}
      className={checked || partial ? "check on" : "check"} onClick={(e) => { e.stopPropagation(); onChange(!checked); }}>
      <Icon name={partial ? "minus" : "check"} size={13} />
    </button>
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

export function NumberField({ value, onChange, label, min, max, step = 1, integer = false }: {
  value: number | null; onChange: (v: number | null) => void; label: string; min?: number; max?: number; step?: number; integer?: boolean;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => { setText(value === null ? "" : String(value)); }, [value]);
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  const bump = (d: number) => onChange(clamp((value ?? 0) + d * step));
  return (
    <div className="numfield">
      <input className="input mono" inputMode={integer ? "numeric" : "decimal"} aria-label={label} value={text}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          if (raw.trim() === "") { onChange(null); return; }
          const n = Number(raw.replace(",", "."));
          onChange(Number.isFinite(n) ? n : Number.NaN);
        }} />
      <button type="button" className="icon-btn" aria-label={`${label} −`} onClick={() => bump(-1)}><Icon name="minus" size={14} /></button>
      <button type="button" className="icon-btn" aria-label={`${label} +`} onClick={() => bump(1)}><Icon name="plus" size={14} /></button>
    </div>
  );
}

export function DatePicker({ value, onChange, label, months, weekdays, clearLabel }: {
  value: string; onChange: (v: string) => void; label: string; months: string[]; weekdays: string[]; clearLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const base = value ? new Date(`${value}T12:00:00`) : new Date();
  const [view, setView] = useState({ y: base.getFullYear(), m: base.getMonth() });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);
  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array.from({ length: first }, () => null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const iso = (d: number) => `${view.y}-${String(view.m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const shift = (d: number) => setView((v) => {
    const n = new Date(v.y, v.m + d, 1);
    return { y: n.getFullYear(), m: n.getMonth() };
  });
  return (
    <div className="datepicker" ref={ref}>
      <button type="button" className="input date-btn mono" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span>{value || "—"}</span><Icon name="calendar" size={16} />
      </button>
      {open && (
        <div className="calendar" role="dialog" aria-label={label}>
          <div className="calendar-head">
            <button type="button" className="icon-btn" aria-label={months[(view.m + 11) % 12]} onClick={() => shift(-1)}><Icon name="chevron-left" size={16} /></button>
            <strong>{months[view.m]} {view.y}</strong>
            <button type="button" className="icon-btn" aria-label={months[(view.m + 1) % 12]} onClick={() => shift(1)}><Icon name="chevron-right" size={16} /></button>
          </div>
          <div className="calendar-grid">
            {weekdays.map((w) => <span key={w} className="calendar-wd">{w}</span>)}
            {cells.map((d, i) => d === null ? <span key={`e${i}`} /> : (
              <button key={d} type="button" className={iso(d) === value ? "calendar-day on" : "calendar-day"}
                onClick={() => { onChange(iso(d)); setOpen(false); }}>{d}</button>
            ))}
          </div>
          <button type="button" className="btn btn-quiet calendar-clear" onClick={() => { onChange(""); setOpen(false); }}>{clearLabel}</button>
        </div>
      )}
    </div>
  );
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function FileField({ label, accept, file, onFile, onClear, clearLabel, busy = false, busyLabel }: {
  label: string; accept: string; file: File | null; onFile: (f: File) => void; onClear: () => void;
  clearLabel: string; busy?: boolean; busyLabel?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  return (
    <div className={drag ? "filefield drag" : "filefield"}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
      <button type="button" className="btn btn-quiet" onClick={() => ref.current?.click()}>
        <Icon name="file-up" />{label}
      </button>
      {file && (
        <span className="file-chip">
          <span className="file-chip-name">{file.name}</span>
          <span className="mono file-chip-size">{formatBytes(file.size)}</span>
          {busy && <span className="progress" role="progressbar" aria-label={busyLabel}><span /></span>}
          <button type="button" className="icon-btn icon-btn-sm" aria-label={clearLabel} onClick={onClear}><Icon name="x" size={14} /></button>
        </span>
      )}
      <input ref={ref} type="file" accept={accept} className="visually-hidden" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </div>
  );
}
