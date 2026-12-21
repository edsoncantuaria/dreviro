import { useState } from "react";
import { download, type Migration } from "../api";
import type { Dict } from "../i18n";
import { Icon } from "../icons";
import type { Notify } from "../lib";
import { Combobox } from "../ui/inputs";

export function ExportsView({ t, migrations, notify, onNew }: { t: Dict; migrations: Migration[]; notify: Notify; onNew: () => void }) {
  const usable = migrations.filter((m) => m.status !== "cancelled" || m.tables.length > 0);
  const [id, setId] = useState<string>(String(usable[0]?.id ?? ""));
  const m = usable.find((x) => String(x.id) === id) ?? usable[0];
  const get = (path: string, name: string) => {
    download(path, name).then(() => notify("ok", name)).catch(() => notify("err", t.errGeneric));
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>{t.navExports}</h1>
        <span className="spacer" />
        {m && <Combobox label={t.migration} value={String(m.id)} onChange={setId} options={usable.map((x) => ({ value: String(x.id), label: x.filename }))} />}
      </header>
      {!m ? (
        <div className="empty">
          <Icon name="download" size={28} />
          <h2>{t.emptyExports}</h2>
          <p className="muted">{t.emptyExportsHelp}</p>
          <button type="button" className="btn btn-primary" onClick={onNew}><Icon name="upload" />{t.sendFile}</button>
        </div>
      ) : (
        <>
          <section className="panel">
            <h2>{t.wholeMigration}</h2>
            <p className="muted">{t.wholeMigrationHelp}</p>
            <div className="row-actions">
              <button type="button" className="btn btn-primary" onClick={() => get(`/api/migrations/${m.id}/export?format=sql`, `dreviro-migration-${m.id}.sql`)}><Icon name="download" />{t.exportSql}</button>
              <button type="button" className="btn btn-quiet" onClick={() => get(`/api/migrations/${m.id}/export?format=csv`, `dreviro-migration-${m.id}.csv`)}>{t.exportCsv}</button>
              <button type="button" className="btn btn-quiet" onClick={() => get(`/api/migrations/${m.id}/export?format=json`, `dreviro-migration-${m.id}.json`)}>{t.exportJson}</button>
            </div>
          </section>
          <section className="panel">
            <h2>{t.report}</h2>
            <p className="muted">{t.reportHelp}</p>
            <div className="row-actions">
              <button type="button" className="btn btn-quiet" onClick={() => get(`/api/migrations/${m.id}/report`, `dreviro-report-${m.id}.txt`)}><Icon name="file-text" />{t.downloadReport}</button>
              <button type="button" className="btn btn-quiet" onClick={() => get(`/api/migrations/${m.id}/report?format=json`, `dreviro-report-${m.id}.json`)}>{t.downloadReportJson}</button>
            </div>
          </section>
          <section>
            <h2>{t.byTable}</h2>
            <div className="grid-wrap">
              <table className="grid">
                <thead><tr><th>{t.tables}</th><th className="num">{t.records}</th><th>CSV · JSON · SQL</th></tr></thead>
                <tbody>
                  {m.tables.map((tb) => (
                    <tr key={tb.id}>
                      <td><strong>{tb.name}</strong></td><td className="num mono">{tb.rowCount}</td>
                      <td className="row-actions">
                        {(["csv", "json", "sql"] as const).map((f) => (
                          <button key={f} type="button" className="btn btn-quiet btn-sm" aria-label={`${t.export} ${tb.name} ${f.toUpperCase()}`}
                            onClick={() => get(`/api/tables/${tb.id}/export?format=${f}`, `${tb.name}.${f}`)}>{f.toUpperCase()}</button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
