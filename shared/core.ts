export type WebType = "text" | "longtext" | "integer" | "number" | "money" | "date" | "boolean" | "binary";

export interface ColumnDef {
  name: string;
  accessType: string;
  webType: WebType;
  nullable: boolean;
  warning: string | null;
}

export interface TableDef {
  name: string;
  columns: ColumnDef[];
  rowCount: number;
}

export type CellValue = string | number | boolean | null;
export type RowData = Record<string, CellValue>;

export type MigrationStatus = "migrated" | "partial" | "cancelled";

export interface MigrationReportTable {
  name: string;
  rows: number;
  columns: number;
  warnings: string[];
}

export interface MigrationReport {
  filename: string;
  status: MigrationStatus;
  migratedAt: string;
  updatedAt?: string;
  reexecutedCount?: number;
  totalRows: number;
  tables: MigrationReportTable[];
  pendingTables: MigrationReportTable[];
  warnings: string[];
}

export interface Plan {
  id: "free" | "pro" | "team";
  priceCents: number;
  maxFileMb: number;
  maxTables: number;
  maxMigrations: number;
  maxRowsPerTable: number;
}

export const PLANS: Plan[] = [
  { id: "free", priceCents: 0, maxFileMb: 5, maxTables: 10, maxMigrations: 3, maxRowsPerTable: 5000 },
  { id: "pro", priceCents: 4900, maxFileMb: 100, maxTables: 100, maxMigrations: 100, maxRowsPerTable: 100000 },
  { id: "team", priceCents: 14900, maxFileMb: 500, maxTables: 500, maxMigrations: 1000, maxRowsPerTable: 500000 },
];

export function planById(id: string): Plan {
  return PLANS.find((p) => p.id === id) ?? PLANS[0]!;
}

const TYPE_MAP: Record<string, { web: WebType; warning: string | null }> = {
  text: { web: "text", warning: null },
  memo: { web: "longtext", warning: null },
  longtext: { web: "longtext", warning: null },
  byte: { web: "integer", warning: null },
  integer: { web: "integer", warning: null },
  long: { web: "integer", warning: null },
  bigint: { web: "integer", warning: "bigint-as-number" },
  single: { web: "number", warning: null },
  double: { web: "number", warning: null },
  numeric: { web: "number", warning: null },
  decimal: { web: "number", warning: null },
  currency: { web: "money", warning: null },
  datetime: { web: "date", warning: null },
  boolean: { web: "boolean", warning: null },
  ole: { web: "binary", warning: "binary-not-editable" },
  attachment: { web: "binary", warning: "binary-not-editable" },
  binary: { web: "binary", warning: "binary-not-editable" },
  repid: { web: "text", warning: "guid-as-text" },
  guid: { web: "text", warning: "guid-as-text" },
};

export function mapAccessType(accessType: string): { web: WebType; warning: string | null } {
  return TYPE_MAP[accessType.toLowerCase()] ?? { web: "text", warning: "unknown-as-text" };
}

export function sqlTypeForWeb(webType: WebType): string {
  switch (webType) {
    case "integer": return "INTEGER";
    case "number": return "DOUBLE PRECISION";
    case "money": return "DECIMAL(19,4)";
    case "date": return "DATE";
    case "boolean": return "BOOLEAN";
    case "binary": return "BYTEA";
    default: return "TEXT";
  }
}

export function validateCell(col: ColumnDef, value: CellValue): string | null {
  if (value === null || value === "") {
    return col.nullable ? null : "required";
  }
  switch (col.webType) {
    case "integer":
      return typeof value === "number" && Number.isInteger(value) ? null : "integer";
    case "number":
    case "money":
      return typeof value === "number" && Number.isFinite(value) ? null : "number";
    case "boolean":
      return typeof value === "boolean" ? null : "boolean";
    case "date":
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
        && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value ? null : "date";
    case "binary":
      return null;
    default:
      return typeof value === "string" ? null : "text";
  }
}

export function coerceCell(col: ColumnDef, raw: unknown): CellValue {
  if (raw === null || raw === undefined || raw === "") return null;
  if (col.webType === "boolean") return raw === true || raw === "true" || raw === 1;
  if (col.webType === "integer" || col.webType === "number" || col.webType === "money") {
    const n = typeof raw === "number" ? raw : Number(String(raw).replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  if (col.webType === "date") {
    if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const d = raw instanceof Date ? raw : new Date(String(raw));
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  return String(raw);
}

function csvEscape(v: CellValue): string {
  if (v === null) return "";
  const s = String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function tableToCsv(columns: ColumnDef[], rows: RowData[]): string {
  const head = columns.map((c) => csvEscape(c.name)).join(",");
  const body = rows.map((r) => columns.map((c) => csvEscape(r[c.name] ?? null)).join(","));
  return [head, ...body].join("\n") + "\n";
}

function sqlIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function sqlValue(col: ColumnDef, v: CellValue): string {
  if (v === null) return "NULL";
  if (col.webType === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

export function tableToDdl(table: Pick<TableDef, "name" | "columns">): string {
  const cols = table.columns.map((c) => `  ${sqlIdent(c.name)} ${sqlTypeForWeb(c.webType)}${c.nullable ? "" : " NOT NULL"}`).join(",\n");
  return `CREATE TABLE ${sqlIdent(table.name)} (\n${cols}\n);`;
}

export function tableToSql(table: TableDef, rows: RowData[]): string {
  const lines = [tableToDdl(table)];
  for (const r of rows) {
    const vals = table.columns.map((c) => sqlValue(c, r[c.name] ?? null)).join(", ");
    lines.push(`INSERT INTO ${sqlIdent(table.name)} VALUES (${vals});`);
  }
  return lines.join("\n") + "\n";
}

export function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "image/gif";
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return null;
}

export function checkoutAmountCents(priceCents: number, payPercent: number): number {
  if (payPercent !== 50 && payPercent !== 100) throw new Error("payPercent must be 50 or 100");
  return Math.round((priceCents * payPercent) / 100);
}

export function formatMigrationReportText(workspaceName: string, migrationId: number, report: MigrationReport): string {
  const lines = [
    `DREVIRO — MIGRATION REPORT #${migrationId}`,
    `Workspace: ${workspaceName}`,
    `Source file: ${report.filename}`,
    `Status: ${report.status}`,
    `Migrated at: ${report.migratedAt}`,
  ];
  if (report.updatedAt) lines.push(`Updated at: ${report.updatedAt}`);
  if (report.reexecutedCount) lines.push(`Re-executions: ${report.reexecutedCount}`);
  lines.push(`Total migrated rows: ${report.totalRows}`, "", "MIGRATED TABLES:");
  for (const tb of report.tables) {
    const warn = tb.warnings.length > 0 ? ` [warnings: ${tb.warnings.join("; ")}]` : "";
    lines.push(`- ${tb.name}: ${tb.rows} rows, ${tb.columns} columns${warn}`);
  }
  lines.push("", "EXCLUDED / PENDING TABLES:");
  if (report.pendingTables.length === 0) {
    lines.push("- None (all tables from source file migrated)");
  } else {
    for (const tb of report.pendingTables) {
      lines.push(`- ${tb.name}: ${tb.rows} source rows, ${tb.columns} columns (not migrated yet)`);
    }
  }
  lines.push("", "TYPE WARNINGS:");
  if (report.warnings.length === 0) {
    lines.push("- None");
  } else {
    for (const w of report.warnings) lines.push(`- ${w}`);
  }
  return lines.join("\n") + "\n";
}

export interface ReceiptInput {
  id: number;
  email: string;
  plan: string;
  status: string;
  provider: string;
  installments: number;
  totalCents: number;
  paidCents: number;
  createdAt: string;
  cancelledAt: string | null;
}

export function formatReceiptText(sub: ReceiptInput): string {
  const remaining = Math.max(0, sub.totalCents - sub.paidCents);
  const brl = (cents: number) => `R$ ${(cents / 100).toFixed(2)}`;
  const lines = [
    `DREVIRO — PAYMENT RECEIPT #DRV-${String(sub.id).padStart(5, "0")}`,
    `Account: ${sub.email}`,
    `Plan: ${sub.plan.toUpperCase()}`,
    `Provider: ${sub.provider}`,
    `Installments: ${sub.installments}x`,
    `Status: ${sub.status}`,
    `Paid amount: ${brl(sub.paidCents)}`,
    `Total plan amount: ${brl(sub.totalCents)}`,
    `Remaining balance: ${brl(remaining)}`,
    `Issued at: ${sub.createdAt}`,
  ];
  if (sub.cancelledAt) lines.push(`Cancelled at: ${sub.cancelledAt} (paid amount preserved)`);
  return lines.join("\n") + "\n";
}
