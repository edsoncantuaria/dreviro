import { useMemo, useState } from "react";
import type { Dict } from "./i18n";
import { Icon } from "./icons";
import { Check, Segmented } from "./ui/inputs";
import { Tip } from "./ui/overlay";
import { formatCell, hasWarning, isNumeric } from "./lib";
import { sqlTypeForWeb, tableToDdl, type ColumnDef, type RowData } from "../shared/core";

export interface BenchTable {
  name: string; columns: ColumnDef[]; rowCount: number; preview?: RowData[];
  state: "new" | "migrated" | "pending";
}

export function Bench({ t, tables, selected, onToggle, onToggleAll, selectable, onOpenRecords }: {
  t: Dict; tables: BenchTable[]; selected: Set<string>; selectable: (tb: BenchTable) => boolean;
  onToggle: (name: string) => void; onToggleAll: (on: boolean) => void; onOpenRecords?: (name: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [railOpen, setRailOpen] = useState(true);
  const [view, setView] = useState("map");
  const [onlyWarn, setOnlyWarn] = useState(false);
  const [inspector, setInspector] = useState(false);
  const [warnOpen, setWarnOpen] = useState<string | null>(null);
  const current = tables.find((x) => x.name === (open ?? tables[0]?.name)) ?? tables[0];
  const pickable = useMemo(() => tables.filter(selectable), [tables, selectable]);
  const allOn = pickable.length > 0 && pickable.every((x) => selected.has(x.name));
  const someOn = pickable.some((x) => selected.has(x.name));
  if (!current) return null;
  const cols = onlyWarn ? current.columns.filter((c) => c.warning) : current.columns;
  const warnText = (code: string) => (t.warns as Record<string, string>)[code] ?? code;
  const stateTag = (s: BenchTable["state"]) => s === "migrated"
    ? <span className="tag tag-ok">{t.stMigrated}</span>
    : s === "pending" ? <span className="tag tag-warn">{t.stPending}</span> : null;

  return (
    <div className={`bench${open ? " is-open" : ""}${railOpen ? "" : " rail-closed"}${inspector ? " with-inspector" : ""}`}>
      <aside className="bench-rail" aria-label={t.tables}>
        <div className="rail-head">
          {pickable.length > 0 && <Check checked={allOn} partial={!allOn && someOn} onChange={onToggleAll} label={t.selectAll} />}
          <strong>{t.tables}</strong>
          <span className="mono muted">{tables.length}</span>
          <Tip text={railOpen ? t.collapseRail : t.expandRail}>
            <button type="button" className="icon-btn rail-toggle" aria-label={railOpen ? t.collapseRail : t.expandRail}
              aria-expanded={railOpen} onClick={() => setRailOpen((v) => !v)}>
              <Icon name={railOpen ? "panel-left-close" : "panel-left-open"} />
            </button>
          </Tip>
        </div>
        <ul>
          {tables.map((tb) => (
            <li key={tb.name} className={tb.name === current.name ? "rail-item on" : "rail-item"}>
              {selectable(tb)
                ? <Check checked={selected.has(tb.name)} onChange={() => onToggle(tb.name)} label={`${t.select} ${tb.name}`} />
                : <span className="check-gap" aria-hidden="true" />}
              <button type="button" className="rail-name" data-initial={tb.name.slice(0, 1)} aria-current={tb.name === current.name}
                onClick={() => { setOpen(tb.name); setWarnOpen(null); }}>
                <span className="rail-title">{tb.name}</span>
                <span className="mono muted">{tb.rowCount}</span>
                {hasWarning(tb.columns) && <span className="rail-warn" aria-label={t.withWarnings}><Icon name="alert-triangle" size={13} /></span>}
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="bench-detail" aria-label={current.name}>
        <div className="detail-head">
          <button type="button" className="btn btn-quiet back-btn" onClick={() => setOpen(null)}>
            <Icon name="chevron-left" />{t.tables}
          </button>
          <div className="detail-title">
            <h2>{current.name}</h2>
            <p className="muted"><span className="mono">{current.rowCount}</span> {t.records} · <span className="mono">{current.columns.length}</span> {t.fields} {stateTag(current.state)}</p>
          </div>
          <span className="spacer" />
          {current.state === "migrated" && onOpenRecords && (
            <button type="button" className="btn btn-quiet" onClick={() => onOpenRecords(current.name)}>
              <Icon name="table-properties" />{t.openRecords}
            </button>
          )}
          <Tip text={t.toggleDdl}>
            <button type="button" className="icon-btn" aria-label={t.toggleDdl} aria-pressed={inspector}
              onClick={() => setInspector((v) => !v)}><Icon name={inspector ? "panel-right-close" : "panel-right-open"} /></button>
          </Tip>
        </div>

        <div className="detail-tools">
          <Segmented label={t.view} value={view} onChange={setView}
            options={[{ value: "map", label: t.mapping }, { value: "preview", label: t.preview }]} />
          {hasWarning(current.columns) && (
            <button type="button" className={onlyWarn ? "chip on" : "chip"} aria-pressed={onlyWarn}
              onClick={() => setOnlyWarn((v) => !v)}>{t.withWarnings}</button>
          )}
        </div>

        {view === "map" ? (
          <div className="map" role="table" aria-label={t.mapping}>
            <div className="map-row map-head" role="row">
              <span role="columnheader">{t.accessField}</span>
              <span role="columnheader">{t.accessType}</span><span aria-hidden="true" />
              <span role="columnheader">{t.webType}</span><span role="columnheader">SQL</span><span role="columnheader" />
            </div>
            {cols.map((c, i) => (
              <div key={`${current.name}-${c.name}`} className={`map-row${current.state === "migrated" ? " settled" : ""}${c.warning ? " has-warn" : ""}`}
                role="row" style={{ "--i": i } as React.CSSProperties}>
                <strong role="cell" className="map-name">{c.name}</strong>
                <span role="cell" className="mono type-cell">{c.accessType}</span>
                <Icon name="arrow-right-left" size={14} className="map-arrow" />
                <span role="cell" className="mono type-cell web">{c.webType}</span>
                <span role="cell" className="mono muted">{sqlTypeForWeb(c.webType)}</span>
                <span role="cell">
                  {c.warning && (
                    <button type="button" className="chip chip-warn" aria-expanded={warnOpen === c.name}
                      onClick={() => setWarnOpen(warnOpen === c.name ? null : c.name)}>
                      <Icon name="alert-triangle" size={13} />{t.warning}
                    </button>
                  )}
                </span>
                {c.warning && warnOpen === c.name && <p className="map-warn" role="note">{warnText(c.warning)}</p>}
              </div>
            ))}
          </div>
        ) : (
          <div className="grid-wrap">
            {current.preview && current.preview.length > 0 ? (
              <table className="grid">
                <thead><tr>{current.columns.map((c) => <th key={c.name} className={isNumeric(c) ? "num" : ""}>{c.name}</th>)}</tr></thead>
                <tbody>
                  {current.preview.map((r, i) => (
                    <tr key={i}>{current.columns.map((c) => <td key={c.name} className={isNumeric(c) ? "num mono" : ""}>{formatCell(c, r[c.name], t)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="muted pad">{t.noPreview}</p>}
          </div>
        )}
      </section>

      {inspector && (
        <aside className="bench-inspector" aria-label={t.toggleDdl}>
          <h3>{t.ddlTitle}</h3>
          <pre className="mono code">{tableToDdl(current)}</pre>
          {hasWarning(current.columns) && (
            <>
              <h3>{t.warnings}</h3>
              <ul className="plain">{current.columns.filter((c) => c.warning).map((c) => (
                <li key={c.name}><strong>{c.name}</strong> — {warnText(c.warning ?? "")}</li>
              ))}</ul>
            </>
          )}
        </aside>
      )}
    </div>
  );
}
