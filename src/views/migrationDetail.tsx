import { useEffect, useMemo, useState } from "react";
import { api, download, type Migration } from "../api";
import { Bench, type BenchTable } from "../bench";
import type { Dict } from "../i18n";
import { Icon } from "../icons";
import { errorText, formatDate, type Notify } from "../lib";
import { Field, FileField } from "../ui/inputs";
import { Menu, Spinner } from "../ui/menu";
import { Confirm, Modal } from "../ui/overlay";
import { StatusTag } from "./migrations";

type Pending = "resume" | "rerun" | "cancel" | "delete";

export function MigrationDetail({ t, lang, migration, notify, onBack, onChanged, onOpenRecords }: {
  t: Dict; lang: string; migration: Migration; notify: Notify;
  onBack: () => void; onChanged: () => Promise<void>; onOpenRecords: (tableId: number) => void;
}) {
  const [pendingCols, setPendingCols] = useState<Map<string, BenchTable>>(new Map());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Pending | null>(null);
  const [reimport, setReimport] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState("");
  const cancelled = migration.status === "cancelled";
  const pendingNames = migration.report.pendingTables.map((x) => x.name);

  useEffect(() => {
    setSelected(new Set(pendingNames));
    if (!migration.importId || pendingNames.length === 0) { setPendingCols(new Map()); return; }
    api.importDetail(migration.importId).then((ins) => setPendingCols(new Map(
      ins.tables.filter((x) => pendingNames.includes(x.name)).map((x) => [x.name, { ...x, state: "pending" as const }]))))
      .catch(() => setPendingCols(new Map()));
  }, [migration.id, migration.updatedAt]);

  const tables: BenchTable[] = useMemo(() => [
    ...migration.tables.map((x) => ({ ...x, state: "migrated" as const })),
    ...migration.report.pendingTables.map((p) => pendingCols.get(p.name) ?? { name: p.name, columns: [], rowCount: p.rows, state: "pending" as const }),
  ], [migration, pendingCols]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setFormError("");
    try { await fn(); await onChanged(); notify("ok", ok); setDialog(null); setReimport(false); setFile(null); }
    catch (e) { const text = errorText(t, e); setFormError(text); if (dialog) notify("err", text); }
    finally { setBusy(false); }
  };

  const reimportNow = () => {
    if (!file) return;
    const form = new FormData();
    form.set("file", file);
    if (password) form.set("password", password);
    void run(() => api.rerunMigration(migration.id, form), t.reimported);
  };

  const toggle = (name: string) => setSelected((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const fileDl = (path: string, name: string) => { download(path, name).catch(() => notify("err", t.errGeneric)); };
  const base = `/api/migrations/${migration.id}`;

  return (
    <div className="page">
      <header className="page-head">
        <button type="button" className="icon-btn" aria-label={t.back} onClick={onBack}><Icon name="chevron-left" /></button>
        <div>
          <h1>{migration.filename}</h1>
          <p className="muted"><StatusTag t={t} status={migration.status} /> · <span className="mono">{migration.report.totalRows}</span> {t.records} · {formatDate(migration.updatedAt ?? migration.createdAt, lang)}
            {migration.report.reexecutedCount ? <> · <span className="mono">{migration.report.reexecutedCount}</span> {t.reruns}</> : null}</p>
        </div>
        <span className="spacer" />
        <Menu label={t.actions} items={[
          { label: t.reimportFile, disabled: cancelled, onClick: () => setReimport(true) },
          { label: t.rerun, disabled: cancelled || !migration.importId, onClick: () => setDialog("rerun") },
          { label: t.downloadReport, onClick: () => fileDl(`${base}/report`, `dreviro-report-${migration.id}.txt`) },
          { label: t.downloadReportJson, onClick: () => fileDl(`${base}/report?format=json`, `dreviro-report-${migration.id}.json`) },
          { label: t.cancelMigration, disabled: cancelled, onClick: () => setDialog("cancel") },
          { label: t.deleteMigration, danger: true, onClick: () => setDialog("delete") },
        ]} />
        {migration.status === "partial" ? (
          <button type="button" className="btn btn-primary" disabled={busy || selected.size === 0}
            onClick={() => run(() => api.resumeMigration(migration.id, [...selected]), t.resumed)}>
            {busy ? <Spinner label={t.migrating} /> : <><Icon name="play" />{t.migrateRest.replace("{n}", String(selected.size))}</>}
          </button>
        ) : migration.tables[0] && !cancelled ? (
          <button type="button" className="btn btn-primary" onClick={() => onOpenRecords(migration.tables[0]!.id)}>
            <Icon name="table-properties" />{t.openRecords}
          </button>
        ) : null}
      </header>

      {cancelled && <div className="notice notice-warn"><Icon name="ban" /><span>{t.cancelledNote}</span></div>}
      {migration.report.warnings.length > 0 && (
        <p className="muted"><Icon name="alert-triangle" size={14} /> <span className="mono">{migration.report.warnings.length}</span> {migration.report.warnings.length === 1 ? t.warning.toLowerCase() : t.warnings.toLowerCase()}</p>
      )}
      {migration.status === "partial" && <p className="muted">{t.partialHelp}</p>}

      {tables.length > 0 && (
        <Bench t={t} tables={tables} selected={selected} selectable={(x) => x.state === "pending" && !cancelled}
          onToggle={toggle} onToggleAll={(on) => setSelected(on ? new Set(pendingNames) : new Set())}
          onOpenRecords={(name) => { const tb = migration.tables.find((x) => x.name === name); if (tb) onOpenRecords(tb.id); }} />
      )}

      {reimport && (
        <Modal heading={t.reimportFile} onClose={() => setReimport(false)} closeLabel={t.close}>
          <p className="confirm-body">{t.reimportBody}</p>
          {formError && <p className="field-error" role="alert">{formError}</p>}
          <FileField label={t.chooseFile} accept=".mdb,.accdb" file={file} onFile={setFile} onClear={() => setFile(null)} clearLabel={t.removeFile} busy={busy} busyLabel={t.inspecting} />
          <Field control label={t.filePassword}>
            <input className="input" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="dialog-actions">
            <button type="button" className="btn btn-quiet" onClick={() => setReimport(false)}>{t.cancel}</button>
            <button type="button" className="btn btn-danger" disabled={!file || busy} onClick={reimportNow}>{t.replaceRecords}</button>
          </div>
        </Modal>
      )}
      {dialog === "rerun" && (
        <Confirm heading={t.rerunTitle} body={t.rerunBody} confirmLabel={t.replaceRecords} cancelLabel={t.keep} closeLabel={t.close} danger
          onConfirm={() => run(() => api.rerunMigration(migration.id), t.reexecuted)} onCancel={() => setDialog(null)} />
      )}
      {dialog === "cancel" && (
        <Confirm heading={t.cancelMigrationTitle} body={t.cancelMigrationBody} confirmLabel={t.cancelMigration} cancelLabel={t.keep} closeLabel={t.close} danger
          onConfirm={() => run(() => api.cancelMigration(migration.id), t.migrationCancelled)} onCancel={() => setDialog(null)} />
      )}
      {dialog === "delete" && (
        <Confirm heading={t.deleteMigrationTitle} body={t.deleteMigrationBody} confirmLabel={t.deleteMigration} cancelLabel={t.keep} closeLabel={t.close} danger
          onConfirm={async () => { await api.deleteMigration(migration.id); await onChanged(); notify("ok", t.migrationDeleted); onBack(); }}
          onCancel={() => setDialog(null)} />
      )}
    </div>
  );
}
