import { useMemo, useState } from "react";
import { api, download, type Migration } from "../api";
import { Icon } from "../icons";
import type { Dict } from "../i18n";
import { errorText, formatDate, statusTone, type Notify } from "../lib";
import { Menu } from "../ui/menu";
import { Confirm } from "../ui/overlay";
import type { MigrationStatus } from "../../shared/core";

export const statusLabel = (t: Dict, s: MigrationStatus): string =>
  s === "migrated" ? t.stMigrated : s === "partial" ? t.stPartial : t.stCancelled;

export function StatusTag({ t, status }: { t: Dict; status: MigrationStatus }) {
  const tone = statusTone(status);
  const icon = tone === "ok" ? "check-circle-2" : tone === "warn" ? "alert-triangle" : "ban";
  return <span className={`tag tag-${tone}`}><Icon name={icon} size={13} />{statusLabel(t, status)}</span>;
}

export function MigrationsView({ t, lang, migrations, notify, onOpen, onNew, onChanged }: {
  t: Dict; lang: string; migrations: Migration[]; notify: Notify;
  onOpen: (id: number) => void; onNew: () => void; onChanged: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | MigrationStatus>("all");
  const [confirm, setConfirm] = useState<{ kind: "cancel" | "delete"; m: Migration } | null>(null);

  const shown = useMemo(() => migrations.filter((m) =>
    (status === "all" || m.status === status) && m.filename.toLowerCase().includes(query.trim().toLowerCase())), [migrations, status, query]);

  if (migrations.length === 0) {
    return (
      <div className="page">
        <header className="page-head"><h1>{t.navMigrations}</h1></header>
        <div className="empty">
          <Icon name="database-zap" size={28} />
          <h2>{t.emptyMigrations}</h2>
          <p className="muted">{t.emptyMigrationsHelp}</p>
          <button type="button" className="btn btn-primary" onClick={onNew}><Icon name="upload" />{t.sendFile}</button>
        </div>
      </div>
    );
  }

  const act = async () => {
    if (!confirm) return;
    try {
      if (confirm.kind === "cancel") { await api.cancelMigration(confirm.m.id); notify("ok", t.migrationCancelled); }
      else { await api.deleteMigration(confirm.m.id); notify("ok", t.migrationDeleted); }
      setConfirm(null);
      await onChanged();
    } catch (e) { setConfirm(null); notify("err", errorText(t, e)); }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{t.navMigrations}</h1><p className="muted"><span className="mono">{migrations.length}</span> {t.migrationsCount}</p></div>
        <span className="spacer" />
        <button type="button" className="btn btn-primary" onClick={onNew}><Icon name="upload" />{t.navNew}</button>
      </header>
      <div className="toolbar">
        <label className="searchbox">
          <Icon name="search" size={16} />
          <input className="input" type="search" placeholder={t.searchMigrations} aria-label={t.searchMigrations}
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {(["all", "migrated", "partial", "cancelled"] as const).map((s) => (
          <button key={s} type="button" className={status === s ? "chip on" : "chip"} aria-pressed={status === s}
            onClick={() => setStatus(s)}>{s === "all" ? t.all : statusLabel(t, s)}</button>
        ))}
      </div>
      <div className="grid-wrap">
        <table className="grid">
          <thead><tr>
            <th>{t.sourceFile}</th><th>{t.status}</th><th className="num">{t.tables}</th>
            <th className="num">{t.records}</th><th>{t.updated}</th><th />
          </tr></thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.id} className="row-link">
                <td><button type="button" className="link-btn" onClick={() => onOpen(m.id)}>{m.filename}</button></td>
                <td><StatusTag t={t} status={m.status} /></td>
                <td className="num mono">{m.report.tables.length}/{m.report.tables.length + m.report.pendingTables.length}</td>
                <td className="num mono">{m.report.totalRows}</td>
                <td className="muted">{formatDate(m.updatedAt ?? m.createdAt, lang)}</td>
                <td className="cell-actions">
                  <Menu label={`${t.actions} ${m.filename}`} items={[
                    { label: t.open, onClick: () => onOpen(m.id) },
                    { label: t.downloadReport, onClick: () => { download(`/api/migrations/${m.id}/report`, `dreviro-report-${m.id}.txt`).catch(() => notify("err", t.errGeneric)); } },
                    { label: t.cancelMigration, disabled: m.status === "cancelled", onClick: () => setConfirm({ kind: "cancel", m }) },
                    { label: t.deleteMigration, danger: true, onClick: () => setConfirm({ kind: "delete", m }) },
                  ]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="muted pad">{t.noResults}</p>}
      </div>
      {confirm && (
        <Confirm heading={confirm.kind === "cancel" ? t.cancelMigrationTitle : t.deleteMigrationTitle}
          body={confirm.kind === "cancel" ? t.cancelMigrationBody : t.deleteMigrationBody}
          confirmLabel={confirm.kind === "cancel" ? t.cancelMigration : t.deleteMigration} cancelLabel={t.keep}
          closeLabel={t.close} danger onConfirm={act} onCancel={() => setConfirm(null)} />
      )}
    </div>
  );
}
