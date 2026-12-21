import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, download, type Migration, type MigrationTable } from "../api";
import type { Dict } from "../i18n";
import { Icon } from "../icons";
import { formatCell, isNumeric, recordError, type Notify } from "../lib";
import { Combobox } from "../ui/inputs";
import { Menu } from "../ui/menu";
import { Confirm } from "../ui/overlay";
import { RecordForm } from "./recordForm";
import type { RowData } from "../../shared/core";

interface Rec { id: number; data: RowData }
const PER_PAGE = 25;

export function RecordsView({ t, migrations, tableId, onTable, notify, onNew }: {
  t: Dict; migrations: Migration[]; tableId: number | null; onTable: (id: number) => void; notify: Notify; onNew: () => void;
}) {
  const choices = useMemo(() => migrations.filter((m) => m.status !== "cancelled")
    .flatMap((m) => m.tables.map((tb) => ({ m, tb }))), [migrations]);
  const current = choices.find((x) => x.tb.id === tableId) ?? choices[0];
  const table: MigrationTable | undefined = current?.tb;
  const [records, setRecords] = useState<Rec[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("");
  const [dir, setDir] = useState("asc");
  const [editing, setEditing] = useState<{ id: number | null; data: RowData } | null>(null);
  const [deleting, setDeleting] = useState<Rec | null>(null);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  const latest = useRef(0);
  const load = useCallback(async () => {
    if (!table) return;
    const ticket = ++latest.current;
    try {
      const r = await api.records(table.id, search, sort, dir, page);
      if (ticket !== latest.current) return;
      setRecords(r.records); setTotal(r.total);
    } catch { notify("err", t.errGeneric); }
  }, [table, search, sort, dir, page, notify, t.errGeneric]);
  const loadRef = useRef(load);
  loadRef.current = load;
  const reload = () => loadRef.current();
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(1); setSearch(""); setSort(""); }, [table?.id]);

  if (!table) {
    return (
      <div className="page">
        <header className="page-head"><h1>{t.navRecords}</h1></header>
        <div className="empty">
          <Icon name="table-properties" size={28} />
          <h2>{t.emptyRecordsNav}</h2>
          <p className="muted">{t.emptyRecordsNavHelp}</p>
          <button type="button" className="btn btn-primary" onClick={onNew}><Icon name="upload" />{t.sendFile}</button>
        </div>
      </div>
    );
  }

  const blank = (): RowData => Object.fromEntries(table.columns.map((c) => [c.name, c.webType === "boolean" ? false : null]));
  const toggleSort = (name: string) => {
    if (sort === name) setDir(dir === "asc" ? "desc" : "asc"); else { setSort(name); setDir("asc"); }
    setPage(1);
  };

  const submit = async (data: RowData): Promise<string | null> => {
    try {
      if (editing?.id === null || editing === null) {
        await api.createRecord(table.id, data);
        notify("ok", t.created, { label: t.exportSql, run: () => { void download(`/api/tables/${table.id}/export?format=sql`, `${table.name}.sql`); } });
      } else {
        await api.updateRecord(table.id, editing.id, data);
        notify("ok", t.saved);
      }
      setEditing(null); await reload();
      return null;
    } catch (e) { return recordError(t, e); }
  };

  const remove = async () => {
    if (!deleting) return;
    const rec = deleting;
    try {
      const r = await api.deleteRecord(table.id, rec.id);
      setDeleting(null); await reload();
      notify("ok", t.deleted, { label: t.undo, run: () => { api.createRecord(table.id, r.deleted).then(() => reload()).catch(() => notify("err", t.errGeneric)); } });
    } catch (e) { setDeleting(null); notify("err", recordError(t, e)); }
  };

  const exp = (f: "csv" | "json" | "sql") => () => {
    download(`/api/tables/${table.id}/export?format=${f}`, `${table.name}.${f}`)
      .then(() => notify("ok", `${t.export} ${f.toUpperCase()}`)).catch(() => notify("err", t.errGeneric));
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{t.navRecords}</h1>
          <p className="muted"><span className="mono">{total}</span> {t.records} · {current?.m.filename}</p>
        </div>
        <span className="spacer" />
        <Combobox label={t.table} value={String(table.id)} searchable searchLabel={t.searchTables} onChange={(v) => onTable(Number(v))}
          options={choices.map((x) => ({ value: String(x.tb.id), label: `${x.tb.name} · ${x.m.filename}` }))} />
        <Menu label={t.export} trigger={<><Icon name="download" />{t.export}</>} items={[
          { label: t.exportCsv, onClick: exp("csv") }, { label: t.exportJson, onClick: exp("json") }, { label: t.exportSql, onClick: exp("sql") },
        ]} />
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ id: null, data: blank() })}><Icon name="plus" />{t.newRecord}</button>
      </header>
      <div className="toolbar">
        <label className="searchbox">
          <Icon name="search" size={16} />
          <input className="input" type="search" placeholder={t.search} aria-label={t.search} value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </label>
      </div>
      {records.length === 0 ? (
        <div className="empty">
          <h2>{search ? t.noResults : t.emptyRecords}</h2>
          {!search && <button type="button" className="btn btn-primary" onClick={() => setEditing({ id: null, data: blank() })}><Icon name="plus" />{t.newRecord}</button>}
        </div>
      ) : (
        <div className="grid-wrap">
          <table className="grid">
            <thead><tr>
              {table.columns.map((c) => (
                <th key={c.name} className={isNumeric(c) ? "num" : ""} aria-sort={sort === c.name ? (dir === "asc" ? "ascending" : "descending") : "none"}>
                  <button type="button" className="th-btn" onClick={() => toggleSort(c.name)}>
                    {c.name}{sort === c.name && <Icon name={dir === "asc" ? "chevron-up" : "chevron-down"} size={13} />}
                  </button>
                </th>
              ))}
              <th />
            </tr></thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id}>
                  {table.columns.map((c) => (
                    <td key={c.name} className={isNumeric(c) ? "num mono" : ""}>
                      {c.webType === "boolean"
                        ? <span className={r.data[c.name] ? "tag tag-ok" : "tag tag-mute"}>{r.data[c.name] ? t.yes : t.no}</span>
                        : formatCell(c, r.data[c.name], t)}
                    </td>
                  ))}
                  <td className="cell-actions">
                    <Menu label={`${t.actions} #${r.id}`} items={[
                      { label: t.edit, onClick: () => setEditing({ id: r.id, data: { ...r.data } }) },
                      { label: t.remove, danger: true, onClick: () => setDeleting(r) },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="pager">
        <button type="button" className="btn btn-quiet" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chevron-left" />{t.previous}</button>
        <span>{t.page} <span className="mono">{page}</span> {t.of} <span className="mono">{pages}</span></span>
        <button type="button" className="btn btn-quiet" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t.next}<Icon name="chevron-right" /></button>
      </div>
      {editing && <RecordForm t={t} table={table} isNew={editing.id === null} initial={editing.data} onSubmit={submit} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm heading={t.confirmDelete} body={t.confirmDeleteBody} confirmLabel={t.yesDelete} cancelLabel={t.keep} closeLabel={t.close}
          danger onConfirm={remove} onCancel={() => setDeleting(null)} />
      )}
    </div>
  );
}
