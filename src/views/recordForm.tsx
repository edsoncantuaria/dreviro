import { useState } from "react";
import type { MigrationTable } from "../api";
import type { Dict } from "../i18n";
import { Field, DatePicker, NumberField, Switch } from "../ui/inputs";
import { Modal } from "../ui/overlay";
import { validateCell, type CellValue, type ColumnDef, type RowData } from "../../shared/core";

const fieldError = (t: Dict, code: string): string =>
  code === "required" ? t.errRequired : code === "date" ? t.errDate : code === "integer" ? t.errInteger
    : code === "boolean" ? t.errBoolean : code === "number" ? t.errNumber : t.errGeneric;

export function RecordForm({ t, table, initial, isNew, onSubmit, onClose }: {
  t: Dict; table: MigrationTable; initial: RowData; isNew: boolean;
  onSubmit: (data: RowData) => Promise<string | null>; onClose: () => void;
}) {
  const [data, setData] = useState<RowData>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (name: string, v: CellValue) => setData((d) => ({ ...d, [name]: v }));

  const submit = async () => {
    const found: Record<string, string> = {};
    for (const c of table.columns) {
      const code = validateCell(c, data[c.name] ?? null);
      if (code) found[c.name] = fieldError(t, code);
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true); setServerError("");
    const err = await onSubmit(data);
    if (err) setServerError(err);
    setBusy(false);
  };

  const input = (c: ColumnDef) => {
    const v = data[c.name] ?? null;
    switch (c.webType) {
      case "boolean": return <Switch label={c.name} yes={t.yes} no={t.no} checked={v === true} onChange={(x) => set(c.name, x)} />;
      case "date": return (
        <DatePicker label={c.name} value={typeof v === "string" ? v : ""} months={t.months} weekdays={t.weekdays}
          clearLabel={t.clear} onChange={(x) => set(c.name, x || null)} />
      );
      case "integer": case "number": case "money": return (
        <NumberField label={c.name} value={typeof v === "number" ? v : null} integer={c.webType === "integer"}
          step={c.webType === "integer" ? 1 : 0.01} onChange={(x) => set(c.name, x)} />
      );
      case "binary": return <p className="muted">{t.binaryNote}</p>;
      case "longtext": return (
        <textarea className="input" rows={4} aria-label={c.name} value={String(v ?? "")} onChange={(e) => set(c.name, e.target.value || null)} />
      );
      default: return <input className="input" aria-label={c.name} value={String(v ?? "")} onChange={(e) => set(c.name, e.target.value || null)} />;
    }
  };

  return (
    <Modal side heading={isNew ? t.newRecord : t.editRecord} onClose={onClose} closeLabel={t.close}>
      <div className="dialog-body">
        {serverError && <p className="field-error" role="alert">{serverError}</p>}
        {table.columns.map((c) => (
          <Field key={c.name} label={`${c.name} · ${c.webType}${c.nullable ? "" : " *"}`} error={errors[c.name]}>{input(c)}</Field>
        ))}
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn btn-quiet" onClick={onClose}>{t.cancel}</button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={submit}>{t.save}</button>
      </div>
    </Modal>
  );
}
