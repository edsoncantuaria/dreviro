import { useCallback, useEffect, useState } from "react";
import { api, download, ApiError, type Inspection, type Migration, type MigrationTable, type Workspace, type BillingSub } from "./api";
import { FileButton, Info, Menu, Modal, Select, Spinner, Switch, DatePicker } from "./components";
import type { Dict } from "./i18n";
import { PLANS, type ColumnDef, type RowData } from "../shared/core";

export type Notify = (kind: "ok" | "warn" | "err", text: string, action?: { label: string; run: () => void }) => void;

export function errorText(t: Dict, e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === "invalid-file" || e.code === "read-failed" || e.code === "no-tables") return t.errInvalidFile;
    if (e.code === "file-too-large") return `${t.errTooLarge}: ${String(e.extra["limitMb"] ?? "")} MB.`;
    if (e.code === "smtp-not-configured") return t.errSmtp;
    if (e.code === "bad-credentials") return t.errBadCredentials;
    if (e.code === "email-taken") return t.errEmailTaken;
    if (e.code === "provider-not-configured") return t.providerMissing;
  }
  return t.errGeneric;
}

const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function PlansView({ t, currentPlan, onChoose }: {
  t: Dict; currentPlan?: string; onChoose?: (plan: string) => void;
}) {
  return (
    <div className="plans-row">
      {PLANS.map((p) => (
        <article key={p.id} className={currentPlan === p.id ? "plan plan-current" : "plan"}>
          <h3>{p.id === "free" ? t.free : p.id}</h3>
          <p className="price num">{p.priceCents === 0 ? t.free : <>{money(p.priceCents)}<small>{t.perMonth}</small></>}</p>
          <ul>
            <li>{t.fileLimit} {p.maxFileMb} MB</li>
            <li>{p.maxTables} {t.tablesLimit}</li>
            <li>{p.maxMigrations} {t.migrationsLimit}</li>
          </ul>
          {currentPlan === p.id
            ? <span className="tag tag-ok">{t.current}</span>
            : onChoose && p.priceCents > 0
              ? <button type="button" className="btn btn-amber" onClick={() => onChoose(p.id)}>{t.choose}</button>
              : null}
        </article>
      ))}
    </div>
  );
}

export function ImportView({ t, workspace, notify, onMigrated, onViewSheet }: {
  t: Dict; workspace: Workspace; notify: Notify; onMigrated: () => void; onViewSheet: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [error, setError] = useState("");
  const [openTable, setOpenTable] = useState<string | null>(null);

  const inspect = async () => {
    if (!file) return;
    setBusy(true); setError("");
    try {
      const form = new FormData();
      form.set("workspaceId", String(workspace.id));
      form.set("file", file);
      if (password) form.set("password", password);
      setInspection(await api.importFile(form));
    } catch (e) { setError(errorText(t, e)); } finally { setBusy(false); }
  };

  const migrate = async () => {
    if (!inspection) return;
    setBusy(true); setError("");
    try {
      await api.migrate(inspection.importId);
      notify("ok", `${t.migrated}: ${inspection.filename}`, { label: t.viewSheet, run: onViewSheet });
      setInspection(null); setFile(null);
      onMigrated();
    } catch (e) { setError(errorText(t, e)); } finally { setBusy(false); }
  };

  return (
    <div>
      <div className="sheet-head">
        <div>
          <h1>{t.importTitle} <Info text={t.infoImport} label={t.importTitle} /></h1>
          <p className="sheet-sub">{workspace.name}</p>
        </div>
        <span className="spacer" />
        <button type="button" className="btn btn-ghost"
          onClick={() => { download("/api/sample", "access-sample.accdb").catch(() => notify("err", t.errGeneric)); }}>
          {t.sample}
        </button>
      </div>
      {error && <p className="form-error" role="alert">× {error}</p>}
      <FileButton label={t.chooseFile} accept=".mdb,.accdb" fileName={file?.name}
        onFile={(f) => { setFile(f); setInspection(null); }} />
      <label className="field" style={{ marginTop: 16, maxWidth: 360 }}>
        {t.filePassword}
        <input className="input" type="password" value={password} autoComplete="off"
          onChange={(e) => setPassword(e.target.value)} />
      </label>
      <button type="button" className="btn btn-petrol" disabled={!file || busy} onClick={inspect}>
        {busy && !inspection ? <Spinner label={t.inspecting} /> : t.inspect}
      </button>

      {inspection && (
        <div style={{ marginTop: 28 }}>
          <h2>{inspection.filename} · {inspection.tables.length} {t.tables.toLowerCase()}</h2>
          {inspection.warnings.length > 0 && (
            <ul className="warn-list" style={{ marginTop: 12 }}>
              {inspection.warnings.map((w) => (
                <li key={w}><span className="tag tag-warn">{t.warning}</span> {w}</li>
              ))}
            </ul>
          )}
          {inspection.tables.map((table) => (
            <section key={table.name} style={{ marginTop: 14 }}>
              <button type="button" className="link-btn" aria-expanded={openTable === table.name}
                onClick={() => setOpenTable(openTable === table.name ? null : table.name)}>
                <strong>{table.name}</strong> — <span className="num">{table.rowCount}</span> {t.records} · {table.columns.length} {t.fields} · {t.fieldsAndWarnings}
              </button>
              {openTable === table.name && (<>
              <div className="data-wrap" style={{ marginTop: 10 }}>
                <table className="data">
                  <thead><tr>
                    <th><button type="button">{t.fields}</button></th>
                    <th><button type="button">{t.accessType}</button></th>
                    <th><button type="button">{t.webType}</button></th>
                    <th><button type="button">{t.note}</button></th>
                  </tr></thead>
                  <tbody>
                    {table.columns.map((c) => (
                      <tr key={c.name}>
                        <td><strong>{c.name}</strong></td>
                        <td>{c.accessType}</td>
                        <td><span className="tag tag-type">{c.webType}</span></td>
                        <td>{c.warning ? <span className="tag tag-warn">{c.warning}</span> : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {table.preview.length > 0 && (
                <>
                  <p className="sheet-sub" style={{ margin: "12px 0 6px" }}>{t.preview}</p>
                  <div className="data-wrap">
                    <table className="data">
                      <thead><tr>{table.columns.map((c) => <th key={c.name}><button type="button">{c.name}</button></th>)}</tr></thead>
                      <tbody>
                        {table.preview.map((r, i) => (
                          <tr key={i}>{table.columns.map((c) => <td key={c.name}>{formatCell(c, r[c.name] ?? null, t)}</td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              </>)}
            </section>
          ))}
          <button type="button" className="btn btn-amber" style={{ marginTop: 26 }} disabled={busy} onClick={migrate}>
            {busy ? <Spinner label={t.migrating} /> : t.migrate}
          </button>
        </div>
      )}
    </div>
  );
}

export function formatCell(col: ColumnDef, v: RowData[string], t: Dict): string {
  if (v === null || v === undefined) return "—";
  if (col.webType === "boolean") return v ? t.yes : t.no;
  if (col.webType === "money" && typeof v === "number") return money(Math.round(v * 100));
  return String(v);
}

export function TableView({ t, table, notify }: { t: Dict; table: MigrationTable; notify: Notify }) {
  const [records, setRecords] = useState<{ id: number; data: RowData }[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("");
  const [dir, setDir] = useState("asc");
  const [editing, setEditing] = useState<{ id: number | null; data: RowData } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [formError, setFormError] = useState("");
  const pages = Math.max(1, Math.ceil(total / 25));

  const load = useCallback(async () => {
    try {
      const r = await api.records(table.id, search, sort, dir, page);
      setRecords(r.records); setTotal(r.total);
    } catch { notify("err", t.errGeneric); }
  }, [table.id, search, sort, dir, page, notify, t.errGeneric]);

  useEffect(() => { load(); }, [load]);

  const toggleSort = (name: string) => {
    if (sort === name) setDir(dir === "asc" ? "desc" : "asc");
    else { setSort(name); setDir("asc"); }
    setPage(1);
  };

  const save = async () => {
    if (!editing) return;
    setFormError("");
    try {
      if (editing.id === null) { await api.createRecord(table.id, editing.data); notify("ok", t.created, { label: t.newRecord, run: () => setEditing({ id: null, data: blank() }) }); }
      else { await api.updateRecord(table.id, editing.id, editing.data); }
      setEditing(null); load();
    } catch (e) {
      if (e instanceof ApiError && e.extra["field"]) {
        setFormError(`${String(e.extra["field"])}: ${e.code === "required" ? t.errRequired : e.code === "date" ? t.errDate : t.errNumber}`);
      } else setFormError(errorText(t, e));
    }
  };

  const blank = (): RowData => Object.fromEntries(table.columns.map((c) => [c.name, c.webType === "boolean" ? false : null]));

  return (
    <div>
      <div className="sheet-head">
        <div>
          <h1>{table.name}</h1>
          <p className="sheet-sub"><span className="num">{total}</span> {t.records}</p>
        </div>
        <span className="spacer" />
        <Menu label={t.export} items={(["csv", "json", "sql"] as const).map((f) => ({
          label: f === "csv" ? t.exportCsv : f === "json" ? t.exportJson : t.exportSql,
          onClick: () => { download(`/api/tables/${table.id}/export?format=${f}`, `${table.name}.${f}`)
            .then(() => notify("ok", t.export)).catch(() => notify("err", t.errGeneric)); },
        }))} />
        <button type="button" className="btn btn-amber" onClick={() => setEditing({ id: null, data: blank() })}>+ {t.newRecord}</button>
      </div>
      <div className="toolbar">
        <input className="input search-box" type="search" placeholder={t.search} aria-label={t.search}
          value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>
      {records.length === 0
        ? <div className="empty"><h2>{t.emptyRecords}</h2>
            <button type="button" className="btn btn-amber" style={{ marginTop: 16 }}
              onClick={() => setEditing({ id: null, data: blank() })}>{t.newRecord}</button></div>
        : (
          <div className="data-wrap">
            <table className="data">
              <thead><tr>
                {table.columns.map((c) => (
                  <th key={c.name} className={c.webType === "money" || c.webType === "number" || c.webType === "integer" ? "num" : ""}>
                    <button type="button" onClick={() => toggleSort(c.name)}>
                      {c.name}{sort === c.name ? (dir === "asc" ? " ↑" : " ↓") : ""}
                    </button>
                  </th>
                ))}
                <th><button type="button">{t.edit}</button></th>
              </tr></thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id}>
                    {table.columns.map((c) => (
                      <td key={c.name} className={c.webType === "money" || c.webType === "number" || c.webType === "integer" ? "num" : ""}>
                        {c.webType === "boolean"
                          ? <span className={r.data[c.name] ? "tag tag-ok" : "tag tag-type"}>{r.data[c.name] ? t.yes : t.no}</span>
                          : formatCell(c, r.data[c.name] ?? null, t)}
                      </td>
                    ))}
                    <td>
                      <Menu label={`${t.actions} ${r.id}`} items={[
                        { label: t.edit, onClick: () => setEditing({ id: r.id, data: { ...r.data } }) },
                        { label: t.remove, danger: true, onClick: () => setDeleting(r.id) },
                      ]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <div className="pager">
        <button type="button" className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t.previous}</button>
        <span>{t.page} <span className="num">{page}</span> {t.of} <span className="num">{pages}</span></span>
        <button type="button" className="btn btn-ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t.next}</button>
      </div>

      {editing && (
        <Modal heading={editing.id === null ? t.newRecord : `${t.edit} — ${table.name}`}
          onClose={() => setEditing(null)} closeLabel={t.close}>
          {formError && <p className="form-error" role="alert">× {formError}</p>}
          {table.columns.map((c) => (
            <label className="field" key={c.name}>
              {c.name} <span className="tag tag-type">{c.webType}</span>
              {c.webType === "boolean" ? (
                <div style={{ marginTop: 6 }}>
                  <Switch label={c.name} yes={t.yes} no={t.no}
                    checked={editing.data[c.name] === true}
                    onChange={(v) => setEditing({ ...editing, data: { ...editing.data, [c.name]: v } })} />
                </div>
              ) : c.webType === "date" ? (
                <DatePicker label={c.name} months={t.monthNames.split(",")}
                  value={typeof editing.data[c.name] === "string" ? (editing.data[c.name] as string) : ""}
                  onChange={(v) => setEditing({ ...editing, data: { ...editing.data, [c.name]: v } })} />
              ) : c.webType === "binary" ? (
                <span className="sheet-sub" style={{ display: "block", marginTop: 6 }}>{t.binaryNote}: {String(editing.data[c.name] ?? "—")}</span>
              ) : c.webType === "longtext" ? (
                <textarea className="input" rows={4}
                  value={String(editing.data[c.name] ?? "")}
                  onChange={(e) => setEditing({ ...editing, data: { ...editing.data, [c.name]: e.target.value || null } })} />
              ) : (
                <input className="input"
                  inputMode={c.webType === "money" || c.webType === "number" || c.webType === "integer" ? "decimal" : undefined}
                  value={editing.data[c.name] === null || editing.data[c.name] === undefined ? "" : String(editing.data[c.name])}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const value = raw === "" ? null
                      : c.webType === "integer" || c.webType === "number" || c.webType === "money"
                        ? Number(raw.replace(",", "."))
                        : raw;
                    setEditing({ ...editing, data: { ...editing.data, [c.name]: value } });
                  }} />
              )}
            </label>
          ))}
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>{t.cancel}</button>
            <button type="button" className="btn btn-amber" onClick={save}>{t.save}</button>
          </div>
        </Modal>
      )}
      {deleting !== null && (
        <Modal heading={t.confirmDelete} onClose={() => setDeleting(null)} closeLabel={t.close}>
          <p>{t.confirmDeleteD}</p>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>{t.cancel}</button>
            <button type="button" className="btn btn-danger" onClick={async () => {
              await api.deleteRecord(table.id, deleting);
              setDeleting(null); notify("ok", t.deleted); load();
            }}>{t.yesDelete}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function ReportView({ t, migration, notify, onOpenTable }: { t: Dict; migration: Migration; notify: Notify; onOpenTable?: (name: string) => void }) {
  const r = migration.report;
  return (
    <div>
      <div className="sheet-head">
        <div><h1>{t.reportTitle}</h1><p className="sheet-sub">{r.filename}</p></div>
        <span className="spacer" />
        <Menu label={t.exportAll} items={(["csv", "json", "sql"] as const).map((f) => ({
          label: `${t.export} ${f.toUpperCase()}`,
          onClick: () => { download(`/api/migrations/${migration.id}/export?format=${f}`, `datvik-migration.${f}`)
            .catch(() => notify("err", t.errGeneric)); },
        }))} />
        {migration.tables[0] && onOpenTable && (
          <button type="button" className="btn btn-amber"
            onClick={() => onOpenTable(migration.tables[0]!.name)}>{t.openTable}: {migration.tables[0].name}</button>
        )}
      </div>
      <div className="kv">
        <div><b className="num">{r.totalRows}</b><span>{t.totalRows}</span></div>
        <div><b className="num">{r.tables.length}</b><span>{t.tables.toLowerCase()}</span></div>
        <div><b style={{ fontSize: 17 }}>{new Date(r.migratedAt).toLocaleString(undefined, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</b><span>{t.migratedAt}</span></div>
        <div><b style={{ fontSize: 17 }}>{r.filename}</b><span>{t.sourceFile}</span></div>
      </div>
      <div className="data-wrap">
        <table className="data">
          <thead><tr>
            <th><button type="button">{t.tables}</button></th>
            <th className="num"><button type="button">{t.records}</button></th>
            <th className="num"><button type="button">{t.fields}</button></th>
            <th><button type="button">{t.note}</button></th>
          </tr></thead>
          <tbody>
            {r.tables.map((table) => (
              <tr key={table.name}>
                <td>{onOpenTable
                    ? <button type="button" className="link-btn" onClick={() => onOpenTable(table.name)}>{table.name}</button>
                    : <strong>{table.name}</strong>}</td>
                <td className="num">{table.rows}</td>
                <td className="num">{table.columns}</td>
                <td>{table.warnings.length === 0
                  ? <span className="tag tag-ok">{t.okLabel}</span>
                  : table.warnings.map((w) => <span key={w} className="tag tag-warn">{w}</span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.warnings.length === 0
        ? <p style={{ marginTop: 16 }}><span className="tag tag-ok">{t.noWarnings}</span></p>
        : <ul className="warn-list" style={{ marginTop: 16 }}>
            {r.warnings.map((w) => <li key={w}><span className="tag tag-warn">{t.warning}</span> {w}</li>)}
          </ul>}
    </div>
  );
}

export function BillingView({ t, currentPlan }: { t: Dict; currentPlan: string }) {
  const [plan, setPlan] = useState("pro");
  const [provider, setProvider] = useState("mercadopago");
  const [installments, setInstallments] = useState("1");
  const [payPercent, setPayPercent] = useState("100");
  const [subs, setSubs] = useState<BillingSub[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.billing().then((b) => setSubs(b.subscriptions)).catch(() => undefined); }, []);

  const checkout = async () => {
    setBusy(true); setError("");
    try {
      const r = await api.checkout(plan, provider, Number(installments), Number(payPercent));
      window.location.href = r.url;
    } catch (e) { setError(errorText(t, e)); setBusy(false); }
  };

  return (
    <div>
      <h1>{t.plans} <Info text={t.infoPlans} label={t.plans} /></h1>
      <div style={{ marginTop: 20 }}>
        <PlansView t={t} currentPlan={currentPlan} onChoose={setPlan} />
      </div>
      <h2 style={{ marginTop: 34 }}>{t.billing}</h2>
      {error && <p className="form-error" role="alert" style={{ marginTop: 12 }}>× {error}</p>}
      <div className="billing-grid" style={{ marginTop: 16 }}>
        <label className="field">{t.plans}
          <Select label={t.plans} value={plan} onChange={setPlan}
            options={PLANS.filter((p) => p.priceCents > 0).map((p) => ({ value: p.id, label: `${p.id} — ${money(p.priceCents)}${t.perMonth}` }))} />
        </label>
        <label className="field">{t.provider}
          <Select label={t.provider} value={provider} onChange={setProvider}
            options={[{ value: "mercadopago", label: "Mercado Pago" }, { value: "stripe", label: "Stripe" }]} />
        </label>
        <label className="field">{t.installments}
          <Select label={t.installments} value={installments} onChange={setInstallments}
            options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}x` }))} />
        </label>
        <label className="field">{t.payNow}
          <Select label={t.payNow} value={payPercent} onChange={setPayPercent}
            options={[{ value: "100", label: t.payFull }, { value: "50", label: t.payHalf }]} />
        </label>
        <button type="button" className="btn btn-amber" disabled={busy} onClick={checkout}>{t.checkout}</button>
      </div>
      {subs.length > 0 && (
        <>
          <h2 style={{ marginTop: 34 }}>{t.history}</h2>
          <div className="data-wrap" style={{ marginTop: 12 }}>
            <table className="data">
              <thead><tr>
                <th><button type="button">{t.plans}</button></th>
                <th><button type="button">{t.provider}</button></th>
                <th className="num"><button type="button">{t.installments}</button></th>
                <th className="num"><button type="button">{t.paid}</button></th>
                <th><button type="button">{t.note}</button></th>
              </tr></thead>
              <tbody>
                {subs.map((s) => (
                  <tr key={s.id}>
                    <td>{s.plan}</td><td>{s.provider}</td>
                    <td className="num">{s.installments}x</td>
                    <td className="num">{money(s.paidCents)} {t.ofTotal} {money(s.totalCents)}</td>
                    <td><span className={s.status === "active" ? "tag tag-ok" : "tag tag-warn"}>{s.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
