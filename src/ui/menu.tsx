import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "../icons";

function useOutside(ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [ref, close]);
}

export interface MenuItem { label: string; onClick: () => void; danger?: boolean; disabled?: boolean }

export function Menu({ label, items, trigger }: { label: string; items: MenuItem[]; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useOutside(ref, () => setOpen(false));
  const move = (e: React.KeyboardEvent) => {
    const nodes = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
    const i = nodes.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { setOpen(false); ref.current?.querySelector<HTMLElement>(".menu-trigger")?.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); nodes[(i + 1) % nodes.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); nodes[(i - 1 + nodes.length) % nodes.length]?.focus(); }
  };
  return (
    <span className="menu" ref={ref} onKeyDown={move}>
      <button type="button" className={trigger ? "btn btn-quiet menu-trigger" : "icon-btn menu-trigger"}
        aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen((v) => !v)}>
        {trigger ?? <Icon name="more-horizontal" />}
      </button>
      {open && (
        <span className="menu-pop" role="menu" aria-label={label}>
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" disabled={it.disabled}
              className={it.danger ? "menu-item danger" : "menu-item"}
              onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>
          ))}
        </span>
      )}
    </span>
  );
}

export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={open ? "disclosure open" : "disclosure"}>
      <button type="button" className="disclosure-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <span>{title}</span><Icon name={open ? "minus" : "plus"} />
      </button>
      <div id={id} className="disclosure-body" hidden={!open}>{children}</div>
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return <span className="spinner" role="status"><span className="spinner-ring" aria-hidden="true" />{label}</span>;
}
