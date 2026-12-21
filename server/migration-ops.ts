import { db, one, all, run, nowIso, type ImportRow, type MigrationRow, type TableRow } from "./db.js";
import type { ParsedDatabase, ParsedTable } from "./access.js";
import type { ColumnDef, MigrationReport, MigrationReportTable, MigrationStatus, Plan } from "../shared/core.js";

function tableWarnings(columns: ColumnDef[]): string[] {
  return columns.filter((col) => col.warning).map((col) => `${col.name}: ${col.warning}`);
}

export function buildMigrationReport(
  migrationId: number,
  filename: string,
  status: MigrationStatus,
  parsed: ParsedDatabase | null,
  migratedAt: string,
  updatedAt?: string,
  reexecutedCount?: number,
): MigrationReport {
  const existingTables = all<TableRow>("SELECT * FROM migration_tables WHERE migration_id = ? ORDER BY id", migrationId);
  const migratedSet = new Set(existingTables.map((t) => t.name));
  let totalRows = 0;
  const tables: MigrationReportTable[] = existingTables.map((t) => {
    const cols = JSON.parse(t.columns_json) as ColumnDef[];
    const rows = one<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE table_id = ?", t.id)?.n ?? 0;
    totalRows += rows;
    return { name: t.name, rows, columns: cols.length, warnings: tableWarnings(cols) };
  });
  const pendingTables: MigrationReportTable[] = parsed
    ? parsed.tables
        .filter((pt) => !migratedSet.has(pt.name))
        .map((pt) => ({ name: pt.name, rows: pt.rowCount, columns: pt.columns.length, warnings: tableWarnings(pt.columns) }))
    : [];
  const allWarnings = parsed
    ? parsed.warnings
    : tables.flatMap((tb) => tb.warnings.map((w) => `${tb.name}.${w}`));
  return {
    filename,
    status,
    migratedAt,
    ...(updatedAt ? { updatedAt } : {}),
    ...(reexecutedCount ? { reexecutedCount } : {}),
    totalRows,
    tables,
    pendingTables,
    warnings: allWarnings,
  };
}

export function migrationView(m: MigrationRow) {
  const tables = all<TableRow>("SELECT * FROM migration_tables WHERE migration_id = ? ORDER BY id", m.id);
  const rawReport = JSON.parse(m.report_json) as Partial<MigrationReport>;
  const status = (m.status || rawReport.status || "migrated") as MigrationStatus;
  const report: MigrationReport = {
    filename: rawReport.filename ?? m.filename,
    status,
    migratedAt: rawReport.migratedAt ?? m.created_at,
    ...(rawReport.updatedAt ? { updatedAt: rawReport.updatedAt } : {}),
    ...(rawReport.reexecutedCount ? { reexecutedCount: rawReport.reexecutedCount } : {}),
    totalRows: tables.reduce((acc, t) => acc + (one<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE table_id = ?", t.id)?.n ?? 0), 0),
    tables: rawReport.tables ?? [],
    pendingTables: rawReport.pendingTables ?? [],
    warnings: rawReport.warnings ?? [],
  };
  return {
    id: m.id,
    workspaceId: m.workspace_id,
    importId: m.import_id,
    filename: m.filename,
    status,
    createdAt: m.created_at,
    updatedAt: m.updated_at,
    report,
    tables: tables.map((t) => ({
      id: t.id,
      name: t.name,
      columns: JSON.parse(t.columns_json) as ColumnDef[],
      rowCount: one<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE table_id = ?", t.id)?.n ?? 0,
    })),
  };
}

function selectSourceTables(parsed: ParsedDatabase, requested?: string[]): ParsedTable[] {
  if (!requested || requested.length === 0) return parsed.tables;
  const reqSet = new Set(requested);
  return parsed.tables.filter((t) => reqSet.has(t.name));
}

export function executeInitialMigration(
  imp: ImportRow,
  userId: number,
  plan: Plan,
  requestedTables?: string[],
): { migrationId: number; report: MigrationReport } | { error: string } {
  const parsed = JSON.parse(imp.payload_json) as ParsedDatabase;
  const chosen = selectSourceTables(parsed, requestedTables);
  if (chosen.length === 0) return { error: "no-tables-selected" };

  const stamp = nowIso();
  const status: MigrationStatus = chosen.length < parsed.tables.length ? "partial" : "migrated";
  const migrationId = run(
    "INSERT INTO migrations (workspace_id, owner_id, import_id, filename, status, report_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, '{}', ?, ?)",
    imp.workspace_id, userId, imp.id, imp.filename, status, stamp, stamp,
  );
  const insertRecord = db.prepare("INSERT INTO records (table_id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?)");
  db.exec("BEGIN");
  try {
    for (const t of chosen) {
      const tableId = run(
        "INSERT INTO migration_tables (migration_id, name, columns_json) VALUES (?, ?, ?)",
        migrationId, t.name, JSON.stringify(t.columns),
      );
      for (const r of t.rows.slice(0, plan.maxRowsPerTable)) {
        insertRecord.run(tableId, JSON.stringify(r), stamp, stamp);
      }
    }
    db.exec("COMMIT");
  } catch {
    db.exec("ROLLBACK");
    run("DELETE FROM migrations WHERE id = ?", migrationId);
    return { error: "migrate-failed" };
  }
  const report = buildMigrationReport(migrationId, imp.filename, status, parsed, stamp);
  run("UPDATE migrations SET report_json = ? WHERE id = ?", JSON.stringify(report), migrationId);
  run("UPDATE imports SET status = ? WHERE id = ?", status, imp.id);
  return { migrationId, report };
}

export function resumePartialMigration(
  m: MigrationRow,
  plan: Plan,
  requestedTables?: string[],
): { report: MigrationReport } | { error: string } {
  if (m.status === "cancelled") return { error: "migration-cancelled" };
  if (!m.import_id) return { error: "no-source-import" };
  const imp = one<ImportRow>("SELECT * FROM imports WHERE id = ? AND owner_id = ?", m.import_id, m.owner_id);
  if (!imp) return { error: "no-source-import" };
  const parsed = JSON.parse(imp.payload_json) as ParsedDatabase;
  const existing = new Set(
    all<{ name: string }>("SELECT name FROM migration_tables WHERE migration_id = ?", m.id).map((x) => x.name),
  );
  const remaining = parsed.tables.filter((t) => !existing.has(t.name));
  const chosen = requestedTables && requestedTables.length > 0
    ? remaining.filter((t) => requestedTables.includes(t.name))
    : remaining;
  if (chosen.length === 0) return { error: "nothing-to-resume" };

  const stamp = nowIso();
  const insertRecord = db.prepare("INSERT INTO records (table_id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?)");
  db.exec("BEGIN");
  try {
    for (const t of chosen) {
      const tableId = run(
        "INSERT INTO migration_tables (migration_id, name, columns_json) VALUES (?, ?, ?)",
        m.id, t.name, JSON.stringify(t.columns),
      );
      for (const r of t.rows.slice(0, plan.maxRowsPerTable)) {
        insertRecord.run(tableId, JSON.stringify(r), stamp, stamp);
      }
    }
    db.exec("COMMIT");
  } catch {
    db.exec("ROLLBACK");
    return { error: "migrate-failed" };
  }

  const prev = JSON.parse(m.report_json) as Partial<MigrationReport>;
  const totalMigrated = existing.size + chosen.length;
  const status: MigrationStatus = totalMigrated < parsed.tables.length ? "partial" : "migrated";
  const report = buildMigrationReport(m.id, m.filename, status, parsed, prev.migratedAt ?? m.created_at, stamp, prev.reexecutedCount);
  run("UPDATE migrations SET status = ?, report_json = ?, updated_at = ? WHERE id = ?", status, JSON.stringify(report), stamp, m.id);
  run("UPDATE imports SET status = ? WHERE id = ?", status, imp.id);
  return { report };
}

export function rerunMigration(
  m: MigrationRow,
  plan: Plan,
  newParsed?: { filename: string; size: number; parsed: ParsedDatabase },
  requestedTables?: string[],
): { report: MigrationReport } | { error: string } {
  if (m.status === "cancelled") return { error: "migration-cancelled" };
  let parsed: ParsedDatabase;
  let filename = m.filename;
  let importId = m.import_id;

  if (newParsed) {
    parsed = newParsed.parsed;
    filename = newParsed.filename;
    if (importId) {
      run("UPDATE imports SET filename = ?, size = ?, payload_json = ? WHERE id = ?",
        filename, newParsed.size, JSON.stringify(parsed), importId);
    } else {
      importId = run("INSERT INTO imports (workspace_id, owner_id, filename, size, status, payload_json, created_at) VALUES (?, ?, ?, ?, 'migrated', ?, ?)",
        m.workspace_id, m.owner_id, filename, newParsed.size, JSON.stringify(parsed), nowIso());
    }
  } else {
    if (!importId) return { error: "no-source-import" };
    const imp = one<ImportRow>("SELECT * FROM imports WHERE id = ? AND owner_id = ?", importId, m.owner_id);
    if (!imp) return { error: "no-source-import" };
    parsed = JSON.parse(imp.payload_json) as ParsedDatabase;
  }

  const existingRows = all<TableRow>("SELECT * FROM migration_tables WHERE migration_id = ? ORDER BY id", m.id);
  const existingByName = new Map(existingRows.map((t) => [t.name, t]));
  const defaultTargets = existingRows.length > 0
    ? parsed.tables.filter((pt) => existingByName.has(pt.name))
    : parsed.tables;
  const targets = requestedTables && requestedTables.length > 0
    ? selectSourceTables(parsed, requestedTables)
    : (defaultTargets.length > 0 ? defaultTargets : parsed.tables);
  if (targets.length === 0) return { error: "no-tables-selected" };

  const stamp = nowIso();
  const insertRecord = db.prepare("INSERT INTO records (table_id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?)");
  db.exec("BEGIN");
  try {
    for (const t of targets) {
      const existingTable = existingByName.get(t.name);
      let tableId: number;
      if (existingTable) {
        tableId = existingTable.id;
        run("UPDATE migration_tables SET columns_json = ? WHERE id = ?", JSON.stringify(t.columns), tableId);
        run("DELETE FROM records WHERE table_id = ?", tableId);
      } else {
        tableId = run("INSERT INTO migration_tables (migration_id, name, columns_json) VALUES (?, ?, ?)",
          m.id, t.name, JSON.stringify(t.columns));
      }
      for (const r of t.rows.slice(0, plan.maxRowsPerTable)) {
        insertRecord.run(tableId, JSON.stringify(r), stamp, stamp);
      }
    }
    db.exec("COMMIT");
  } catch {
    db.exec("ROLLBACK");
    return { error: "migrate-failed" };
  }

  const afterTablesCount = one<{ n: number }>("SELECT COUNT(*) AS n FROM migration_tables WHERE migration_id = ?", m.id)?.n ?? 0;
  const status: MigrationStatus = afterTablesCount < parsed.tables.length ? "partial" : "migrated";
  const prev = JSON.parse(m.report_json) as Partial<MigrationReport>;
  const count = (prev.reexecutedCount ?? 0) + 1;
  const report = buildMigrationReport(m.id, filename, status, parsed, prev.migratedAt ?? m.created_at, stamp, count);
  run("UPDATE migrations SET import_id = ?, filename = ?, status = ?, report_json = ?, updated_at = ? WHERE id = ?",
    importId, filename, status, JSON.stringify(report), stamp, m.id);
  if (importId) run("UPDATE imports SET status = ? WHERE id = ?", status, importId);
  return { report };
}

export function cancelMigration(m: MigrationRow): MigrationReport {
  const stamp = nowIso();
  const prev = JSON.parse(m.report_json) as Partial<MigrationReport>;
  const imp = m.import_id ? one<ImportRow>("SELECT * FROM imports WHERE id = ?", m.import_id) : undefined;
  const parsed = imp ? (JSON.parse(imp.payload_json) as ParsedDatabase) : null;
  const report = buildMigrationReport(m.id, m.filename, "cancelled", parsed, prev.migratedAt ?? m.created_at, stamp, prev.reexecutedCount);
  run("UPDATE migrations SET status = 'cancelled', report_json = ?, updated_at = ? WHERE id = ?", JSON.stringify(report), stamp, m.id);
  if (m.import_id) run("UPDATE imports SET status = 'cancelled' WHERE id = ?", m.import_id);
  return report;
}

export function deleteMigration(m: MigrationRow): void {
  const tables = all<TableRow>("SELECT * FROM migration_tables WHERE migration_id = ?", m.id);
  db.exec("BEGIN");
  try {
    for (const tb of tables) run("DELETE FROM records WHERE table_id = ?", tb.id);
    run("DELETE FROM migration_tables WHERE migration_id = ?", m.id);
    run("DELETE FROM migrations WHERE id = ?", m.id);
    if (m.import_id) run("UPDATE imports SET status = 'cancelled' WHERE id = ?", m.import_id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
