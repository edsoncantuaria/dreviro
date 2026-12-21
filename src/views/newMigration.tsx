import { useCallback, useEffect, useState } from "react";
import { api, download, type Inspection, type Workspace } from "../api";
import { Bench, type BenchTable } from "../bench";
import type { Dict } from "../i18n";
import { Icon } from "../icons";
import { errorText, hasWarning, type Notify } from "../lib";
import { Field, FileField, formatBytes } from "../ui/inputs";
import { Menu, Spinner } from "../ui/menu";

export function NewMigrationView({ t, workspace, notify, onMigrated, onUpgrade }: {
  t: Dict; workspace: Workspace; notify: Notify; onMigrated: (migrationId: number) => void; onUpgrade: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"inspect" | "migrate" | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [open, setOpen] = useState<Inspection[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<{ text: string; upgrade: boolean } | null>(null);

  useEffect(() => { api.pendingImports().then((r) => setOpen(r.imports)).catch(() => undefined); }, []);

  const show = useCallback((ins: Inspection) => {
    setInspection(ins);
    setSelected(new Set(ins.tables.map((x) => x.name)));
  }, []);

  const fail = (e: unknown) => {
    const text = errorText(t, e);
    setError({ text, upgrade: /limit|too-large|too-many/.test(String((e as { code?: string }).code ?? "")) });
  };

  const inspect = async () => {
    if (!file) return;
    setBusy("inspect"); setError(null);
    try {
      const form = new FormData();
      form.set("workspaceId", String(workspace.id));
      form.set("file", file);
      if (password) form.set("password", password);
      const ins = await api.importFile(form);
      show(ins);
      setOpen((list) => [ins, ...list]);
    } catch (e) { fail(e); } finally { setBusy(null); }
  };

  const migrate = async () => {
    if (!inspection) return;
    setBusy("migrate"); setError(null);
    try {
      const all = selected.size === inspection.tables.length;
      const r = await api.migrate(inspection.importId, all ? undefined : [...selected]);
      notify("ok", `${t.migrated}: ${inspection.filename}`);
      onMigrated(r.migrationId);
    } catch (e) { fail(e); } finally { setBusy(null); }
  };

  const discard = async () => {
    if (!inspection) return;
    try {
      await api.cancelImport(inspection.importId);
      setOpen((list) => list.filter((x) => x.importId !== inspection.importId));
      setInspection(null); setFile(null);
      notify("ok", t.inspectionDiscarded);
    } catch (e) { notify("err", errorText(t, e)); }
  };

  const tables: BenchTable[] = inspection?.tables.map((x) => ({ ...x, state: "new" as const })) ?? [];
  const toggle = (name: string) => setSelected((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const rows = tables.filter((x) => selected.has(x.name)).reduce((a, x) => a + x.rowCount, 0);

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{t.navNew}</h1><p className="muted">{workspace.name}</p></div>
        <span className="spacer" />
        {inspection && (
          <>
            <Menu label={t.actions} items={[
              { label: t.chooseOther, onClick: () => { setInspection(null); setFile(null); } },
              { label: t.discard, danger: true, onClick: discard },
            ]} />
            <button type="button" className="btn btn-primary" disabled={selected.size === 0 || busy !== null} onClick={migrate}>
              {busy === "migrate" ? <Spinner label={t.migrating} /> : <><Icon name="arrow-right-left" />{t.migrateN.replace("{n}", String(selected.size))}</>}
            </button>
          </>
        )}
      </header>

      {error && (
        <div className="notice notice-err" role="alert">
          <Icon name="x-circle" /><span>{error.text}</span>
          {error.upgrade && <button type="button" className="btn btn-quiet" onClick={onUpgrade}>{t.seePlans}</button>}
        </div>
      )}

      {!inspection ? (
        <div className="split">
          <section className="panel">
            <h2>{t.sendFile}</h2>
            <p className="muted">{t.sendFileHelp}</p>
            <FileField label={t.chooseFile} accept=".mdb,.accdb" file={file} busy={busy === "inspect"} busyLabel={t.inspecting}
              onFile={(f) => { setFile(f); setError(null); }} onClear={() => setFile(null)} clearLabel={t.removeFile} />
            <Field control label={t.filePassword} hint={t.filePasswordHint}>
              <input className="input" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <div className="row-actions">
              <button type="button" className="btn btn-primary" disabled={!file || busy !== null} onClick={inspect}>
                {busy === "inspect" ? <Spinner label={t.inspecting} /> : <><Icon name="upload" />{t.inspect}</>}
              </button>
              <button type="button" className="btn btn-quiet"
                onClick={() => { download("/api/sample", "access-sample.accdb").catch(() => notify("err", t.errGeneric)); }}>
                <Icon name="download" />{t.sample}
              </button>
            </div>
            <p className="field-hint">{t.sampleNote}</p>
          </section>
          <section className="panel">
            <h2>{t.openInspections}</h2>
            {open.length === 0 ? <p className="muted">{t.noOpenInspections}</p> : (
              <ul className="list">
                {open.map((x) => (
                  <li key={x.importId}>
                    <div><strong>{x.filename}</strong>
                      <p className="muted"><span className="mono">{x.tables.length}</span> {t.tables.toLowerCase()} · <span className="mono">{formatBytes(x.size)}</span></p></div>
                    <button type="button" className="btn btn-quiet" onClick={() => show(x)}>{t.openInspection}</button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <>
          <div className="summary">
            <span><b className="mono">{inspection.filename}</b></span>
            <span><b className="mono">{formatBytes(inspection.size)}</b> {t.size}</span>
            <span><b className="mono">{selected.size}/{tables.length}</b> {t.tables.toLowerCase()}</span>
            <span><b className="mono">{rows}</b> {t.records}</span>
            <span><b className="mono">{tables.filter((x) => hasWarning(x.columns)).length}</b> {t.withWarnings.toLowerCase()}</span>
          </div>
          {inspection.warnings.length > 0 && (
            <ul className="notice notice-warn plain">{inspection.warnings.map((w) => <li key={w}><Icon name="alert-triangle" />{w}</li>)}</ul>
          )}
          <p className="muted">{t.subsetHelp}</p>
          <Bench t={t} tables={tables} selected={selected} selectable={() => true} onToggle={toggle}
            onToggleAll={(on) => setSelected(on ? new Set(tables.map((x) => x.name)) : new Set())} />
        </>
      )}
    </div>
  );
}
