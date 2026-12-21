import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const fallbackDb = existsSync("data/datvik.db") && !existsSync("data/dreviro.db")
  ? "data/datvik.db"
  : "data/dreviro.db";
const dbPath = process.env.DREVIRO_DB ?? process.env.DATVIK_DB ?? fallbackDb;
if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reset_tokens (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS workspaces (
  id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL,
  logo_mime TEXT, logo BLOB, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS imports (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES workspaces(id),
  owner_id INTEGER NOT NULL, filename TEXT NOT NULL, size INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'inspected', payload_json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS migrations (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES workspaces(id),
  owner_id INTEGER NOT NULL, import_id INTEGER REFERENCES imports(id),
  filename TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'migrated',
  report_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT);
CREATE TABLE IF NOT EXISTS migration_tables (
  id INTEGER PRIMARY KEY, migration_id INTEGER NOT NULL REFERENCES migrations(id),
  name TEXT NOT NULL, columns_json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY, table_id INTEGER NOT NULL REFERENCES migration_tables(id),
  data_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_records_table ON records(table_id);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), plan TEXT NOT NULL,
  status TEXT NOT NULL, provider TEXT NOT NULL, provider_ref TEXT,
  installments INTEGER NOT NULL DEFAULT 1, total_cents INTEGER NOT NULL,
  paid_cents INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, cancelled_at TEXT);
CREATE TABLE IF NOT EXISTS webhook_events (
  event_key TEXT PRIMARY KEY, provider TEXT NOT NULL, created_at TEXT NOT NULL);
`);

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn("migrations", "import_id", "INTEGER REFERENCES imports(id)");
ensureColumn("migrations", "status", "TEXT NOT NULL DEFAULT 'migrated'");
ensureColumn("migrations", "updated_at", "TEXT");
ensureColumn("subscriptions", "cancelled_at", "TEXT");

export interface UserRow { id: number; name: string; email: string; pass_hash: string; plan: string; created_at: string }
export interface WorkspaceRow { id: number; owner_id: number; name: string; logo_mime: string | null; logo: Uint8Array | null; created_at: string }
export interface ImportRow { id: number; workspace_id: number; owner_id: number; filename: string; size: number; status: string; payload_json: string; created_at: string }
export interface MigrationRow { id: number; workspace_id: number; owner_id: number; import_id: number | null; filename: string; status: string; report_json: string; created_at: string; updated_at: string | null }
export interface TableRow { id: number; migration_id: number; name: string; columns_json: string }
export interface RecordRow { id: number; table_id: number; data_json: string; created_at: string; updated_at: string }
export interface SubscriptionRow { id: number; user_id: number; plan: string; status: string; provider: string; provider_ref: string | null; installments: number; total_cents: number; paid_cents: number; created_at: string; cancelled_at: string | null }

export function one<T>(sql: string, ...params: (string | number | null)[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}
export function all<T>(sql: string, ...params: (string | number | null)[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}
export function run(sql: string, ...params: (string | number | null | Uint8Array)[]): number {
  const r = db.prepare(sql).run(...params);
  return Number(r.lastInsertRowid);
}
export const nowIso = (): string => new Date().toISOString();
