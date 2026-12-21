import { ApiError } from "./api";
import type { Dict } from "./i18n";
import type { ColumnDef, MigrationStatus, RowData } from "../shared/core";

export type Notify = (kind: "ok" | "warn" | "err", text: string, action?: { label: string; run: () => void }) => void;

export const money = (cents: number): string =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function errorText(t: Dict, e: unknown): string {
  if (!(e instanceof ApiError)) return t.errGeneric;
  const x = e.extra;
  switch (e.code) {
    case "invalid-file": case "read-failed": case "no-tables": return t.errInvalidFile;
    case "invalid-extension": return t.errExtension;
    case "invalid-logo": return t.errLogo;
    case "file-too-large": return `${t.errTooLarge}: ${String(x["limitMb"] ?? "")} MB`;
    case "too-many-tables": return `${t.errTooManyTables}: ${String(x["limit"] ?? "")}`;
    case "migration-limit": return `${t.errMigrationLimit}: ${String(x["limit"] ?? "")}`;
    case "smtp-not-configured": return t.errSmtp;
    case "bad-credentials": return t.errBadCredentials;
    case "email-taken": return t.errEmailTaken;
    case "invalid-token": return t.errToken;
    case "rate-limited": return t.errRate;
    case "provider-not-configured": return t.providerMissing;
    case "no-tables-selected": return t.errNoTables;
    case "migration-cancelled": return t.errCancelled;
    case "already-migrated": return t.errAlreadyMigrated;
    case "no-remaining-balance": return t.errNoBalance;
    case "invalid-input": return t.errInput;
    case "provider-error": return t.errProvider;
    default: return t.errGeneric;
  }
}

export function recordError(t: Dict, e: unknown): string {
  if (e instanceof ApiError && e.extra["field"]) {
    const kind = e.code === "required" ? t.errRequired : e.code === "date" ? t.errDate
      : e.code === "integer" ? t.errInteger : e.code === "boolean" ? t.errBoolean : e.code === "number" ? t.errNumber : t.errGeneric;
    return `${String(e.extra["field"])}: ${kind}`;
  }
  return errorText(t, e);
}

export const statusTone = (s: MigrationStatus): "ok" | "warn" | "err" =>
  s === "migrated" ? "ok" : s === "partial" ? "warn" : "err";

export const hasWarning = (cols: ColumnDef[]): boolean => cols.some((c) => c.warning);

export const isNumeric = (c: ColumnDef): boolean => c.webType === "money" || c.webType === "number" || c.webType === "integer";

export function formatCell(col: ColumnDef, v: RowData[string] | undefined, t: Dict): string {
  if (v === null || v === undefined) return "—";
  if (col.webType === "boolean") return v ? t.yes : t.no;
  if (col.webType === "money" && typeof v === "number") return money(Math.round(v * 100));
  return String(v);
}

export function formatDate(iso: string, lang: string): string {
  return new Date(iso).toLocaleString(lang, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
