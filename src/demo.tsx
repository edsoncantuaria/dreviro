import { useMemo, useState } from "react";
import { Bench, type BenchTable } from "./bench";
import type { Dict } from "./i18n";
import { Icon } from "./icons";
import { formatCell, isNumeric } from "./lib";
import { Segmented } from "./ui/inputs";
import {
  formatMigrationReportText, mapAccessType, tableToCsv, tableToSql,
  type ColumnDef, type MigrationReport, type RowData,
} from "../shared/core";

type Spec = [name: string, accessType: string, nullable?: boolean];

const col = ([name, accessType, nullable = true]: Spec): ColumnDef => {
  const m = mapAccessType(accessType);
  return { name, accessType, webType: m.web, nullable, warning: m.warning };
};

const SOURCE: { name: string; cols: Spec[]; rows: RowData[] }[] = [
  { name: "Clientes", cols: [["Codigo", "Long", false], ["Nome", "Text", false], ["Cidade", "Text"], ["Saldo", "Currency"], ["Ativo", "Boolean"], ["Foto", "Attachment"]],
    rows: [
      { Codigo: 1, Nome: "Padaria Central", Cidade: "São Paulo", Saldo: 1240, Ativo: true, Foto: null },
      { Codigo: 2, Nome: "Oficina do Bairro", Cidade: "Campinas", Saldo: 860.5, Ativo: true, Foto: null },
      { Codigo: 3, Nome: "Papelaria Sul", Cidade: "Curitiba", Saldo: 0, Ativo: false, Foto: null },
    ] },
  { name: "Pedidos", cols: [["Numero", "Long", false], ["Cliente", "Text"], ["Emissao", "DateTime"], ["Total", "Currency"], ["Chave", "GUID"], ["Obs", "Memo"]],
    rows: [
      { Numero: 1042, Cliente: "Padaria Central", Emissao: "2026-11-03", Total: 380, Chave: "7b1e0c1a-2f5d", Obs: "Entrega manhã" },
      { Numero: 1043, Cliente: "Oficina do Bairro", Emissao: "2026-11-05", Total: 1120, Chave: "a90c44d2-18bb", Obs: null },
    ] },
  { name: "Produtos", cols: [["Codigo", "Text", false], ["Descricao", "Text"], ["Preco", "Currency"], ["Estoque", "BigInt"]],
    rows: [
      { Codigo: "A-01", Descricao: "Parafuso sextavado", Preco: 0.8, Estoque: 1240 },
      { Codigo: "A-02", Descricao: "Porca travante", Preco: 0.45, Estoque: 860 },
      { Codigo: "B-10", Descricao: "Caixa organizadora", Preco: 34.9, Estoque: 42 },
    ] },
];

export function BenchDemo({ t, onStart }: { t: Dict; onStart: () => void }) {
  const [migrated, setMigrated] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set(["Clientes", "Pedidos"]));
  const [extra, setExtra] = useState<Record<string, RowData[]>>({});
  const [after, setAfter] = useState("records");
  const [fmt, setFmt] = useState("sql");
  const [tab, setTab] = useState("Clientes");

  const tables: BenchTable[] = useMemo(() => SOURCE.map((s) => ({
    name: s.name, columns: s.cols.map(col), rowCount: s.rows.length + (extra[s.name]?.length ?? 0),
    preview: [...s.rows, ...(extra[s.name] ?? [])], state: migrated.has(s.name) ? "migrated" : "new",
  })), [migrated, extra]);

  const done = tables.filter((x) => x.state === "migrated");
  const active = done.find((x) => x.name === tab) ?? done[0];
  const toggle = (n: string) => setSelected((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; });
  const migrate = () => setMigrated((m) => new Set([...m, ...selected]));
  const addRow = () => {
    if (!active) return;
    const fresh: RowData = Object.fromEntries(active.columns.map((c) => [c.name, c.webType === "money" || c.webType === "integer" ? 1 : c.webType === "boolean" ? true : c.webType === "date" ? "2026-12-21" : c.webType === "binary" ? null : t.demoNewValue]));
    setExtra((e) => ({ ...e, [active.name]: [...(e[active.name] ?? []), fresh] }));
  };

  const report: MigrationReport = {
    filename: "exemplo.accdb", status: done.length === tables.length ? "migrated" : "partial", migratedAt: "2026-12-21T12:00:00.000Z",
    totalRows: done.reduce((a, x) => a + x.rowCount, 0),
    tables: done.map((x) => ({ name: x.name, rows: x.rowCount, columns: x.columns.length, warnings: x.columns.filter((c) => c.warning).map((c) => `${c.name}: ${c.warning}`) })),
    pendingTables: tables.filter((x) => x.state !== "migrated").map((x) => ({ name: x.name, rows: x.rowCount, columns: x.columns.length, warnings: [] })),
    warnings: done.flatMap((x) => x.columns.filter((c) => c.warning).map((c) => `${x.name}.${c.name}: ${c.warning}`)),
  };

  return (
    <div className="demo" aria-label={t.demoLabel}>
      <div className="demo-bar">
        <span className="tag tag-warn">{t.example}</span>
        <span className="mono">exemplo.accdb</span>
        <span className="spacer" />
        <button type="button" className="btn btn-primary" disabled={selected.size === 0 || selected.size === [...selected].filter((n) => migrated.has(n)).length}
          onClick={migrate}><Icon name="arrow-right-left" />{t.migrateN.replace("{n}", String([...selected].filter((n) => !migrated.has(n)).length))}</button>
      </div>
      <Bench t={t} tables={tables} selected={selected} selectable={(x) => x.state !== "migrated"} onToggle={toggle}
        onToggleAll={(on) => setSelected(on ? new Set(tables.filter((x) => x.state !== "migrated").map((x) => x.name)) : new Set())} />
      {active ? (
        <div className="demo-after">
          <div className="demo-tabs">
            <Segmented label={t.demoAfter} value={after} onChange={setAfter}
              options={[{ value: "records", label: t.navRecords }, { value: "export", label: t.navExports }, { value: "report", label: t.report }]} />
            {after !== "report" && (
              <Segmented label={t.tables} value={active.name} onChange={setTab} options={done.map((x) => ({ value: x.name, label: x.name }))} />
            )}
          </div>
          {after === "records" && (
            <>
              <div className="grid-wrap"><table className="grid">
                <thead><tr>{active.columns.map((c) => <th key={c.name} className={isNumeric(c) ? "num" : ""}>{c.name}</th>)}</tr></thead>
                <tbody>{(active.preview ?? []).map((r, i) => (
                  <tr key={i}>{active.columns.map((c) => <td key={c.name} className={isNumeric(c) ? "num mono" : ""}>{formatCell(c, r[c.name], t)}</td>)}</tr>
                ))}</tbody>
              </table></div>
              <button type="button" className="btn btn-quiet" onClick={addRow}><Icon name="plus" />{t.newRecord}</button>
            </>
          )}
          {after === "export" && (
            <>
              <Segmented label={t.export} value={fmt} onChange={setFmt} options={[{ value: "sql", label: "SQL" }, { value: "csv", label: "CSV" }]} />
              <pre className="mono code">{fmt === "sql"
                ? tableToSql({ name: active.name, columns: active.columns, rowCount: active.rowCount }, active.preview ?? [])
                : tableToCsv(active.columns, active.preview ?? [])}</pre>
            </>
          )}
          {after === "report" && <pre className="mono code">{formatMigrationReportText("Exemplo", 1, report)}</pre>}
        </div>
      ) : (
        <p className="demo-hint muted">{t.demoHint}</p>
      )}
      <p className="demo-foot muted">{t.demoFoot} <button type="button" className="link-btn" onClick={onStart}>{t.startCta}</button></p>
    </div>
  );
}
