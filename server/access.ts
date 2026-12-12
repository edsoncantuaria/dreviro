import MDBReader from "mdb-reader";
import { mapAccessType, type ColumnDef, type RowData, type TableDef, type CellValue } from "../shared/core.js";

export interface ParsedTable extends TableDef { rows: RowData[]; preview: RowData[] }
export interface ParsedDatabase { tables: ParsedTable[]; warnings: string[] }

function cellValue(col: ColumnDef, raw: unknown): CellValue {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw;
  if (typeof raw === "bigint") return Number(raw);
  if (raw instanceof Uint8Array) return `[${raw.length} bytes]`;
  if (typeof raw === "object") return JSON.stringify(raw);
  const s = String(raw);
  if (col.webType === "money" || col.webType === "number" || col.webType === "integer") {
    const n = Number(s);
    return Number.isFinite(n) ? n : s;
  }
  return s;
}

export function parseAccessFile(buffer: Buffer, password?: string): ParsedDatabase {
  let reader: MDBReader;
  try {
    reader = new MDBReader(buffer, password ? { password } : undefined);
  } catch {
    throw new Error("invalid-file");
  }
  let names: string[];
  try {
    names = reader.getTableNames();
  } catch {
    throw new Error("invalid-file");
  }
  if (names.length === 0) throw new Error("no-tables");
  const warnings: string[] = [];
  const tables: ParsedTable[] = names.map((name) => {
    const table = reader.getTable(name);
    const columns: ColumnDef[] = table.getColumns().map((c) => {
      const mapped = mapAccessType(String(c.type));
      if (mapped.warning) warnings.push(`${name}.${c.name}: ${mapped.warning}`);
      return { name: c.name, accessType: String(c.type), webType: mapped.web, nullable: c.nullable !== false, warning: mapped.warning };
    });
    let rawRows: Record<string, unknown>[];
    try {
      rawRows = table.getData() as Record<string, unknown>[];
    } catch {
      throw new Error("read-failed");
    }
    const rows: RowData[] = rawRows.map((r) => {
      const out: RowData = {};
      for (const col of columns) out[col.name] = cellValue(col, r[col.name]);
      return out;
    });
    return { name, columns, rowCount: table.rowCount, rows, preview: rows.slice(0, 8) };
  });
  return { tables, warnings };
}
