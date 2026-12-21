import { Hono, type Context, type Next } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { one, all, run, nowIso, type UserRow, type WorkspaceRow, type ImportRow, type MigrationRow, type TableRow, type RecordRow, type SubscriptionRow } from "./db.js";
import { parseAccessFile, type ParsedDatabase } from "./access.js";
import { sendResetEmail, smtpConfigured, createStripeCheckout, createMercadoPagoCheckout, verifyStripeSignature, verifyMercadoPagoSignature, emitEcosystemWebhook } from "./providers.js";
import { executeInitialMigration, resumePartialMigration, rerunMigration, cancelMigration, deleteMigration, migrationView } from "./migration-ops.js";
import { PLANS, planById, validateCell, coerceCell, tableToCsv, tableToSql, detectImageMime, checkoutAmountCents, formatMigrationReportText, formatReceiptText, type ColumnDef, type RowData } from "../shared/core.js";

type Env = { Variables: { user: UserRow } };
export const app = new Hono<Env>();

const sha = (s: string): string => createHash("sha256").update(s).digest("hex");
function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pw, salt, 64).toString("hex")}`;
}
function checkPassword(pw: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const calc = scryptSync(pw, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return calc.length === expected.length && timingSafeEqual(calc, expected);
}

const hits = new Map<string, { count: number; reset: number }>();
function rateLimit(key: string, max = 25): boolean {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.reset < now) { hits.set(key, { count: 1, reset: now + 60_000 }); return true; }
  entry.count += 1;
  return entry.count <= max;
}

function isSecureRequest(c: Context): boolean {
  return Boolean(process.env.APP_URL?.startsWith("https://") || c.req.header("x-forwarded-proto") === "https");
}

async function requireUser(c: Context<Env>, next: Next): Promise<Response | void> {
  const token = getCookie(c, "dreviro_session") ?? getCookie(c, "datvik_session");
  if (!token) return c.json({ error: "unauthorized" }, 401);
  const session = one<{ user_id: number; expires_at: number }>(
    "SELECT user_id, expires_at FROM sessions WHERE token_hash = ?", sha(token));
  if (!session || session.expires_at < Date.now()) return c.json({ error: "unauthorized" }, 401);
  const user = one<UserRow>("SELECT * FROM users WHERE id = ?", session.user_id);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  c.set("user", user);
  await next();
}

function startSession(c: Context, userId: number): void {
  const token = randomBytes(32).toString("hex");
  run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
    sha(token), userId, Date.now() + 30 * 24 * 3600_000);
  setCookie(c, "dreviro_session", token, {
    httpOnly: true, sameSite: "Lax", secure: isSecureRequest(c), path: "/", maxAge: 30 * 24 * 3600,
  });
}

const publicUser = (u: UserRow) => ({ id: u.id, name: u.name, email: u.email, plan: u.plan });
const download = (body: string, filename: string, type: string): Response =>
  new Response(body, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${filename}"` } });

app.get("/api/health", (c) => c.json({ ok: true, service: "dreviro" }));
app.get("/api/plans", (c) => c.json({ plans: PLANS }));

app.post("/api/auth/register", async (c) => {
  if (!rateLimit(`reg:${c.req.header("x-forwarded-for") ?? "local"}`)) return c.json({ error: "rate-limited" }, 429);
  const body = await c.req.json<{ name?: string; email?: string; password?: string }>().catch((): { name?: string; email?: string; password?: string } => ({}));
  const name = (body.name ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 8) return c.json({ error: "invalid-input" }, 400);
  if (one("SELECT id FROM users WHERE email = ?", email)) return c.json({ error: "email-taken" }, 409);
  const id = run("INSERT INTO users (name, email, pass_hash, created_at) VALUES (?, ?, ?, ?)",
    name, email, hashPassword(password), nowIso());
  startSession(c, id);
  return c.json({ user: publicUser(one<UserRow>("SELECT * FROM users WHERE id = ?", id)!) }, 201);
});

app.post("/api/auth/login", async (c) => {
  if (!rateLimit(`login:${c.req.header("x-forwarded-for") ?? "local"}`)) return c.json({ error: "rate-limited" }, 429);
  const body = await c.req.json<{ email?: string; password?: string }>().catch((): { email?: string; password?: string } => ({}));
  const user = one<UserRow>("SELECT * FROM users WHERE email = ?", (body.email ?? "").trim().toLowerCase());
  if (!user || !checkPassword(body.password ?? "", user.pass_hash)) return c.json({ error: "bad-credentials" }, 401);
  startSession(c, user.id);
  return c.json({ user: publicUser(user) });
});

app.post("/api/auth/logout", (c) => {
  for (const name of ["dreviro_session", "datvik_session"]) {
    const token = getCookie(c, name);
    if (token) run("DELETE FROM sessions WHERE token_hash = ?", sha(token));
    deleteCookie(c, name, { path: "/" });
  }
  return c.json({ ok: true });
});

app.post("/api/auth/forgot", async (c) => {
  if (!rateLimit(`forgot:${c.req.header("x-forwarded-for") ?? "local"}`, 5)) return c.json({ error: "rate-limited" }, 429);
  if (!smtpConfigured()) return c.json({ error: "smtp-not-configured" }, 503);
  const body = await c.req.json<{ email?: string }>().catch((): { email?: string } => ({}));
  const user = one<UserRow>("SELECT * FROM users WHERE email = ?", (body.email ?? "").trim().toLowerCase());
  if (user) {
    const token = randomBytes(32).toString("hex");
    run("INSERT INTO reset_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
      sha(token), user.id, Date.now() + 3600_000);
    const appUrl = process.env.APP_URL ?? "http://localhost:8787";
    await sendResetEmail(user.email, `${appUrl}/?reset=${token}`);
  }
  return c.json({ ok: true });
});

app.post("/api/auth/reset", async (c) => {
  const body = await c.req.json<{ token?: string; password?: string }>().catch((): { token?: string; password?: string } => ({}));
  if (!body.token || (body.password ?? "").length < 8) return c.json({ error: "invalid-input" }, 400);
  const row = one<{ user_id: number; expires_at: number; used: number }>(
    "SELECT user_id, expires_at, used FROM reset_tokens WHERE token_hash = ?", sha(body.token));
  if (!row || row.used || row.expires_at < Date.now()) return c.json({ error: "invalid-token" }, 400);
  run("UPDATE reset_tokens SET used = 1 WHERE token_hash = ?", sha(body.token));
  run("UPDATE users SET pass_hash = ? WHERE id = ?", hashPassword(body.password!), row.user_id);
  run("DELETE FROM sessions WHERE user_id = ?", row.user_id);
  return c.json({ ok: true });
});

for (const prefix of ["/api/workspaces", "/api/imports", "/api/migrations", "/api/tables", "/api/billing", "/api/account", "/api/me", "/api/sample"]) {
  app.use(prefix, requireUser);
  app.use(`${prefix}/*`, requireUser);
}

app.get("/api/me", (c) => c.json({ user: publicUser(c.get("user")) }));

const workspaceView = (w: WorkspaceRow) => ({ id: w.id, name: w.name, hasLogo: Boolean(w.logo), createdAt: w.created_at });
const ownedWorkspace = (c: Context<Env>, id: number) =>
  one<WorkspaceRow>("SELECT * FROM workspaces WHERE id = ? AND owner_id = ?", id, c.get("user").id);
const ownedMigration = (c: Context<Env>, id: number) =>
  one<MigrationRow>("SELECT * FROM migrations WHERE id = ? AND owner_id = ?", id, c.get("user").id);
const ownedTable = (c: Context<Env>, id: number) =>
  one<TableRow & { migration_status: string }>(
    `SELECT t.*, m.status AS migration_status FROM migration_tables t
     JOIN migrations m ON m.id = t.migration_id WHERE t.id = ? AND m.owner_id = ?`, id, c.get("user").id);

async function readLogo(form: FormData): Promise<{ mime: string; bytes: Uint8Array } | null | "invalid"> {
  const file = form.get("logo");
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > 2 * 1024 * 1024) return "invalid";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectImageMime(bytes);
  return mime ? { mime, bytes } : "invalid";
}

app.get("/api/workspaces", (c) => {
  const rows = all<WorkspaceRow>("SELECT * FROM workspaces WHERE owner_id = ? ORDER BY id", c.get("user").id);
  return c.json({ workspaces: rows.map(workspaceView) });
});

app.post("/api/workspaces", async (c) => {
  const form = await c.req.formData().catch(() => null);
  const name = String(form?.get("name") ?? "").trim();
  if (!form || !name) return c.json({ error: "invalid-input" }, 400);
  const logo = await readLogo(form);
  if (logo === "invalid") return c.json({ error: "invalid-logo" }, 400);
  const id = run("INSERT INTO workspaces (owner_id, name, logo_mime, logo, created_at) VALUES (?, ?, ?, ?, ?)",
    c.get("user").id, name, logo?.mime ?? null, logo?.bytes ?? null, nowIso());
  return c.json({ workspace: workspaceView(one<WorkspaceRow>("SELECT * FROM workspaces WHERE id = ?", id)!) }, 201);
});

app.patch("/api/workspaces/:id", async (c) => {
  const ws = ownedWorkspace(c, Number(c.req.param("id")));
  if (!ws) return c.json({ error: "not-found" }, 404);
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: "invalid-input" }, 400);
  const name = String(form.get("name") ?? ws.name).trim() || ws.name;
  if (form.get("removeLogo") === "1") {
    run("UPDATE workspaces SET name = ?, logo_mime = NULL, logo = NULL WHERE id = ?", name, ws.id);
  } else {
    const logo = await readLogo(form);
    if (logo === "invalid") return c.json({ error: "invalid-logo" }, 400);
    if (logo) run("UPDATE workspaces SET name = ?, logo_mime = ?, logo = ? WHERE id = ?", name, logo.mime, logo.bytes, ws.id);
    else run("UPDATE workspaces SET name = ? WHERE id = ?", name, ws.id);
  }
  return c.json({ workspace: workspaceView(one<WorkspaceRow>("SELECT * FROM workspaces WHERE id = ?", ws.id)!) });
});

app.get("/api/workspaces/:id/logo", (c) => {
  const ws = ownedWorkspace(c, Number(c.req.param("id")));
  if (!ws?.logo || !ws.logo_mime) return c.json({ error: "not-found" }, 404);
  return new Response(Buffer.from(ws.logo), { headers: { "Content-Type": ws.logo_mime, "Cache-Control": "private, max-age=60" } });
});

app.get("/api/sample", () => {
  const path = join(process.cwd(), "test", "fixtures", "access-sample.accdb");
  if (!existsSync(path)) return new Response("not found", { status: 404 });
  return new Response(readFileSync(path), {
    headers: { "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="access-sample.accdb"' },
  });
});

function formatInspection(imp: ImportRow) {
  const parsed = JSON.parse(imp.payload_json) as ParsedDatabase;
  return {
    importId: imp.id, filename: imp.filename, size: imp.size, status: imp.status,
    createdAt: imp.created_at, warnings: parsed.warnings,
    tables: parsed.tables.map((t) => ({ name: t.name, columns: t.columns, rowCount: t.rowCount, preview: t.preview })),
  };
}

app.get("/api/imports", (c) => {
  const rows = all<ImportRow>("SELECT * FROM imports WHERE owner_id = ? AND status = 'inspected' ORDER BY id DESC", c.get("user").id);
  return c.json({ imports: rows.map(formatInspection) });
});

app.get("/api/imports/:id", (c) => {
  const imp = one<ImportRow>("SELECT * FROM imports WHERE id = ? AND owner_id = ?", Number(c.req.param("id")), c.get("user").id);
  if (!imp) return c.json({ error: "not-found" }, 404);
  return c.json(formatInspection(imp));
});

app.post("/api/imports/:id/cancel", (c) => {
  const imp = one<ImportRow>("SELECT * FROM imports WHERE id = ? AND owner_id = ?", Number(c.req.param("id")), c.get("user").id);
  if (!imp) return c.json({ error: "not-found" }, 404);
  if (imp.status !== "inspected") return c.json({ error: "cannot-cancel" }, 409);
  run("UPDATE imports SET status = 'cancelled' WHERE id = ?", imp.id);
  return c.json({ ok: true });
});

async function parseUploadedAccess(file: unknown, password: string | undefined, maxFileMb: number, maxTables: number):
  Promise<{ parsed: ParsedDatabase; filename: string; size: number } | { error: string; status: 400 | 413 | 422; extra?: Record<string, unknown> }> {
  if (!(file instanceof File)) return { error: "invalid-input", status: 400 };
  if (!/\.(mdb|accdb)$/i.test(file.name)) return { error: "invalid-extension", status: 400 };
  if (file.size > maxFileMb * 1024 * 1024) return { error: "file-too-large", status: 413, extra: { limitMb: maxFileMb } };
  let parsed: ParsedDatabase;
  try {
    parsed = parseAccessFile(Buffer.from(await file.arrayBuffer()), password);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "invalid-file", status: 422 };
  }
  if (parsed.tables.length > maxTables) return { error: "too-many-tables", status: 413, extra: { limit: maxTables } };
  return { parsed, filename: file.name, size: file.size };
}

app.post("/api/imports", async (c) => {
  const user = c.get("user");
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: "invalid-input" }, 400);
  const ws = ownedWorkspace(c, Number(form.get("workspaceId")));
  if (!ws) return c.json({ error: "not-found" }, 404);
  const plan = planById(user.plan);
  const up = await parseUploadedAccess(form.get("file"), String(form.get("password") ?? "") || undefined, plan.maxFileMb, plan.maxTables);
  if ("error" in up) return c.json({ error: up.error, ...up.extra }, up.status);
  const id = run("INSERT INTO imports (workspace_id, owner_id, filename, size, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ws.id, user.id, up.filename, up.size, JSON.stringify(up.parsed), nowIso());
  return c.json(formatInspection(one<ImportRow>("SELECT * FROM imports WHERE id = ?", id)!), 201);
});

app.post("/api/imports/:id/migrate", async (c) => {
  const user = c.get("user");
  const imp = one<ImportRow>("SELECT * FROM imports WHERE id = ? AND owner_id = ?", Number(c.req.param("id")), user.id);
  if (!imp) return c.json({ error: "not-found" }, 404);
  if (imp.status !== "inspected") return c.json({ error: "already-migrated" }, 409);
  const plan = planById(user.plan);
  const count = one<{ n: number }>("SELECT COUNT(*) AS n FROM migrations WHERE owner_id = ? AND status != 'cancelled'", user.id)?.n ?? 0;
  if (count >= plan.maxMigrations) return c.json({ error: "migration-limit", limit: plan.maxMigrations }, 403);
  const body = await c.req.json<{ tables?: string[] }>().catch((): { tables?: string[] } => ({}));
  const res = executeInitialMigration(imp, user.id, plan, body.tables);
  if ("error" in res) return c.json({ error: res.error }, res.error === "no-tables-selected" ? 400 : 500);
  void emitEcosystemWebhook("migration.completed", `migration-${res.migrationId}-init`, { migrationId: res.migrationId, report: res.report });
  return c.json(res, 201);
});

app.get("/api/migrations", (c) => {
  const rows = all<MigrationRow>("SELECT * FROM migrations WHERE owner_id = ? ORDER BY id DESC", c.get("user").id);
  return c.json({ migrations: rows.map(migrationView) });
});

app.post("/api/migrations/:id/resume", async (c) => {
  const m = ownedMigration(c, Number(c.req.param("id")));
  if (!m) return c.json({ error: "not-found" }, 404);
  const body = await c.req.json<{ tables?: string[] }>().catch((): { tables?: string[] } => ({}));
  const res = resumePartialMigration(m, planById(c.get("user").plan), body.tables);
  if ("error" in res) return c.json({ error: res.error }, res.error === "migration-cancelled" ? 409 : 400);
  const updated = ownedMigration(c, m.id)!;
  void emitEcosystemWebhook("migration.resumed", `migration-${m.id}-${updated.updated_at ?? ""}`, { migrationId: m.id, report: res.report });
  return c.json({ migration: migrationView(updated), report: res.report });
});

app.post("/api/migrations/:id/rerun", async (c) => {
  const user = c.get("user");
  const m = ownedMigration(c, Number(c.req.param("id")));
  if (!m) return c.json({ error: "not-found" }, 404);
  const plan = planById(user.plan);
  const ct = c.req.header("content-type") ?? "";
  let newParsed: { filename: string; size: number; parsed: ParsedDatabase } | undefined;
  let tables: string[] | undefined;

  if (ct.includes("multipart/form-data")) {
    const form = await c.req.formData().catch(() => null);
    if (!form) return c.json({ error: "invalid-input" }, 400);
    const rawTables = String(form.get("tables") ?? "").trim();
    if (rawTables) tables = JSON.parse(rawTables) as string[];
    if (form.get("file") instanceof File) {
      const up = await parseUploadedAccess(form.get("file"), String(form.get("password") ?? "") || undefined, plan.maxFileMb, plan.maxTables);
      if ("error" in up) return c.json({ error: up.error, ...up.extra }, up.status);
      newParsed = up;
    }
  } else {
    const body = await c.req.json<{ tables?: string[] }>().catch((): { tables?: string[] } => ({}));
    tables = body.tables;
  }

  const res = rerunMigration(m, plan, newParsed, tables);
  if ("error" in res) return c.json({ error: res.error }, res.error === "migration-cancelled" ? 409 : 400);
  const updated = ownedMigration(c, m.id)!;
  return c.json({ migration: migrationView(updated), report: res.report });
});

app.post("/api/migrations/:id/cancel", (c) => {
  const m = ownedMigration(c, Number(c.req.param("id")));
  if (!m) return c.json({ error: "not-found" }, 404);
  if (m.status === "cancelled") return c.json({ migration: migrationView(m) });
  const report = cancelMigration(m);
  return c.json({ migration: migrationView(ownedMigration(c, m.id)!), report });
});

app.delete("/api/migrations/:id", (c) => {
  const m = ownedMigration(c, Number(c.req.param("id")));
  if (!m) return c.json({ error: "not-found" }, 404);
  deleteMigration(m);
  return c.json({ ok: true });
});

app.get("/api/migrations/:id/report", (c) => {
  const m = ownedMigration(c, Number(c.req.param("id")));
  if (!m) return c.json({ error: "not-found" }, 404);
  const view = migrationView(m);
  const ws = one<WorkspaceRow>("SELECT * FROM workspaces WHERE id = ?", m.workspace_id);
  const format = c.req.query("format") ?? "txt";
  if (format === "json") {
    return download(JSON.stringify(view.report, null, 2), `dreviro-report-${m.id}.json`, "application/json");
  }
  return download(formatMigrationReportText(ws?.name ?? "Workspace", m.id, view.report), `dreviro-report-${m.id}.txt`, "text/plain; charset=utf-8");
});

app.get("/api/migrations/:id/export", (c) => {
  const m = ownedMigration(c, Number(c.req.param("id")));
  if (!m) return c.json({ error: "not-found" }, 404);
  const format = c.req.query("format") ?? "json";
  const view = migrationView(m);
  const data = view.tables.map((t) => ({
    name: t.name, columns: t.columns,
    rows: all<RecordRow>("SELECT * FROM records WHERE table_id = ? ORDER BY id", t.id)
      .map((r) => JSON.parse(r.data_json) as RowData),
  }));
  if (format === "sql") {
    const body = data.map((t) => tableToSql({ name: t.name, columns: t.columns, rowCount: t.rows.length }, t.rows)).join("\n");
    return download(body, "dreviro-migration.sql", "application/sql");
  }
  if (format === "csv") {
    const body = data.map((t) => `# ${t.name}\n${tableToCsv(t.columns, t.rows)}`).join("\n");
    return download(body, "dreviro-migration.csv", "text/csv");
  }
  return download(JSON.stringify(Object.fromEntries(data.map((t) => [t.name, t.rows])), null, 2),
    "dreviro-migration.json", "application/json");
});

app.get("/api/tables/:id/records", (c) => {
  const t = ownedTable(c, Number(c.req.param("id")));
  if (!t) return c.json({ error: "not-found" }, 404);
  const columns = JSON.parse(t.columns_json) as ColumnDef[];
  const search = (c.req.query("search") ?? "").toLowerCase();
  const sort = c.req.query("sort") ?? "";
  const dir = c.req.query("dir") === "desc" ? -1 : 1;
  const page = Math.max(1, Number(c.req.query("page") ?? 1));
  const perPage = Math.min(100, Math.max(5, Number(c.req.query("perPage") ?? 25)));
  let rows = all<RecordRow>("SELECT * FROM records WHERE table_id = ? ORDER BY id", t.id)
    .map((r) => ({ id: r.id, data: JSON.parse(r.data_json) as RowData }));
  if (search) rows = rows.filter((r) => Object.values(r.data).some((v) => String(v ?? "").toLowerCase().includes(search)));
  if (sort && columns.some((col) => col.name === sort)) {
    rows.sort((a, b) => {
      const va = a.data[sort]; const vb = b.data[sort];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      return (va < vb ? -1 : va > vb ? 1 : 0) * dir;
    });
  }
  return c.json({ records: rows.slice((page - 1) * perPage, page * perPage), total: rows.length, page, perPage, columns, name: t.name });
});

function validatedData(columns: ColumnDef[], input: Record<string, unknown>): { data: RowData } | { error: string; field: string } {
  const data: RowData = {};
  for (const col of columns) {
    if (col.webType === "binary") { data[col.name] = typeof input[col.name] === "string" ? (input[col.name] as string) : null; continue; }
    const value = coerceCell(col, input[col.name]);
    const err = validateCell(col, value);
    if (err) return { error: err, field: col.name };
    data[col.name] = value;
  }
  return { data };
}

function syncTableRowCountInReport(migrationId: number): void {
  const m = one<MigrationRow>("SELECT * FROM migrations WHERE id = ?", migrationId);
  if (!m) return;
  const view = migrationView(m);
  const updatedReport = {
    ...view.report,
    totalRows: view.tables.reduce((acc, tb) => acc + tb.rowCount, 0),
    tables: view.tables.map((tb) => ({
      name: tb.name,
      rows: tb.rowCount,
      columns: tb.columns.length,
      warnings: tb.columns.filter((c) => c.warning).map((c) => `${c.name}: ${c.warning}`),
    })),
  };
  run("UPDATE migrations SET report_json = ? WHERE id = ?", JSON.stringify(updatedReport), migrationId);
}

app.post("/api/tables/:id/records", async (c) => {
  const t = ownedTable(c, Number(c.req.param("id")));
  if (!t) return c.json({ error: "not-found" }, 404);
  if (t.migration_status === "cancelled") return c.json({ error: "migration-cancelled" }, 409);
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const result = validatedData(JSON.parse(t.columns_json) as ColumnDef[], body);
  if ("error" in result) return c.json(result, 400);
  const id = run("INSERT INTO records (table_id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?)",
    t.id, JSON.stringify(result.data), nowIso(), nowIso());
  syncTableRowCountInReport(t.migration_id);
  return c.json({ id, data: result.data }, 201);
});

app.patch("/api/tables/:id/records/:recordId", async (c) => {
  const t = ownedTable(c, Number(c.req.param("id")));
  if (!t) return c.json({ error: "not-found" }, 404);
  if (t.migration_status === "cancelled") return c.json({ error: "migration-cancelled" }, 409);
  const record = one<RecordRow>("SELECT * FROM records WHERE id = ? AND table_id = ?", Number(c.req.param("recordId")), t.id);
  if (!record) return c.json({ error: "not-found" }, 404);
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const result = validatedData(JSON.parse(t.columns_json) as ColumnDef[], body);
  if ("error" in result) return c.json(result, 400);
  run("UPDATE records SET data_json = ?, updated_at = ? WHERE id = ?", JSON.stringify(result.data), nowIso(), record.id);
  return c.json({ id: record.id, data: result.data });
});

app.delete("/api/tables/:id/records/:recordId", (c) => {
  const t = ownedTable(c, Number(c.req.param("id")));
  if (!t) return c.json({ error: "not-found" }, 404);
  if (t.migration_status === "cancelled") return c.json({ error: "migration-cancelled" }, 409);
  const rec = one<RecordRow>("SELECT * FROM records WHERE id = ? AND table_id = ?", Number(c.req.param("recordId")), t.id);
  if (!rec) return c.json({ error: "not-found" }, 404);
  run("DELETE FROM records WHERE id = ? AND table_id = ?", rec.id, t.id);
  syncTableRowCountInReport(t.migration_id);
  return c.json({ ok: true, deleted: JSON.parse(rec.data_json) as RowData });
});

app.get("/api/tables/:id/export", (c) => {
  const t = ownedTable(c, Number(c.req.param("id")));
  if (!t) return c.json({ error: "not-found" }, 404);
  const columns = JSON.parse(t.columns_json) as ColumnDef[];
  const rows = all<RecordRow>("SELECT * FROM records WHERE table_id = ? ORDER BY id", t.id)
    .map((r) => JSON.parse(r.data_json) as RowData);
  const format = c.req.query("format") ?? "csv";
  const safe = t.name.replace(/[^a-zA-Z0-9_-]+/g, "_");
  if (format === "sql") return download(tableToSql({ name: t.name, columns, rowCount: rows.length }, rows), `${safe}.sql`, "application/sql");
  if (format === "json") return download(JSON.stringify(rows, null, 2), `${safe}.json`, "application/json");
  return download(tableToCsv(columns, rows), `${safe}.csv`, "text/csv");
});

app.get("/api/billing", (c) => {
  const subs = all<SubscriptionRow>("SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC", c.get("user").id);
  return c.json({
    plan: c.get("user").plan,
    providers: { stripe: Boolean(process.env.STRIPE_SECRET_KEY), mercadopago: Boolean(process.env.MERCADO_PAGO_ACCESS_TOKEN) },
    subscriptions: subs.map((s) => ({
      id: s.id, plan: s.plan, status: s.status, provider: s.provider, installments: s.installments,
      totalCents: s.total_cents, paidCents: s.paid_cents, remainingCents: Math.max(0, s.total_cents - s.paid_cents),
      hasReceipt: s.paid_cents > 0, createdAt: s.created_at, cancelledAt: s.cancelled_at,
    })),
  });
});

app.post("/api/billing/checkout", async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{ plan?: string; provider?: string; installments?: number; payPercent?: number }>().catch((): { plan?: string; provider?: string; installments?: number; payPercent?: number } => ({}));
  const plan = PLANS.find((p) => p.id === body.plan && p.priceCents > 0);
  const installments = Math.trunc(body.installments ?? 1);
  const payPercent = body.payPercent ?? 100;
  if (!plan || installments < 1 || installments > 12 || (payPercent !== 50 && payPercent !== 100)
    || (body.provider !== "stripe" && body.provider !== "mercadopago")) {
    return c.json({ error: "invalid-input" }, 400);
  }
  const amount = checkoutAmountCents(plan.priceCents, payPercent);
  const subId = run(
    "INSERT INTO subscriptions (user_id, plan, status, provider, installments, total_cents, created_at) VALUES (?, ?, 'pending', ?, ?, ?, ?)",
    user.id, plan.id, body.provider, installments, plan.priceCents, nowIso());
  try {
    const input = { planName: plan.id, amountCents: amount, installments, email: user.email, reference: String(subId) };
    const url = body.provider === "stripe" ? await createStripeCheckout(input) : await createMercadoPagoCheckout(input);
    return c.json({ url, subscriptionId: subId, amountCents: amount });
  } catch (e) {
    run("UPDATE subscriptions SET status = 'failed' WHERE id = ?", subId);
    const msg = e instanceof Error ? e.message : "provider-error";
    return c.json({ error: msg === "provider-not-configured" ? msg : "provider-error", detail: msg }, msg === "provider-not-configured" ? 503 : 502);
  }
});

app.post("/api/billing/subscriptions/:id/pay-remaining", async (c) => {
  const user = c.get("user");
  const sub = one<SubscriptionRow>("SELECT * FROM subscriptions WHERE id = ? AND user_id = ?", Number(c.req.param("id")), user.id);
  if (!sub) return c.json({ error: "not-found" }, 404);
  const remaining = sub.total_cents - sub.paid_cents;
  if (sub.status !== "partially-paid" || remaining <= 0) return c.json({ error: "no-remaining-balance" }, 409);
  try {
    const input = { planName: sub.plan, amountCents: remaining, installments: 1, email: user.email, reference: `${sub.id}:rem` };
    const url = sub.provider === "stripe" ? await createStripeCheckout(input) : await createMercadoPagoCheckout(input);
    return c.json({ url, subscriptionId: sub.id, amountCents: remaining });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "provider-error";
    return c.json({ error: msg === "provider-not-configured" ? msg : "provider-error", detail: msg }, msg === "provider-not-configured" ? 503 : 502);
  }
});

app.post("/api/billing/subscriptions/:id/cancel", (c) => {
  const user = c.get("user");
  const sub = one<SubscriptionRow>("SELECT * FROM subscriptions WHERE id = ? AND user_id = ?", Number(c.req.param("id")), user.id);
  if (!sub) return c.json({ error: "not-found" }, 404);
  const stamp = nowIso();
  run("UPDATE subscriptions SET status = 'cancelled', cancelled_at = ? WHERE id = ?", stamp, sub.id);
  const otherActive = one<SubscriptionRow>(
    "SELECT * FROM subscriptions WHERE user_id = ? AND status IN ('active', 'partially-paid') ORDER BY id DESC LIMIT 1", user.id);
  run("UPDATE users SET plan = ? WHERE id = ?", otherActive?.plan ?? "free", user.id);
  return c.json({ ok: true, preservedPaidCents: sub.paid_cents });
});

app.get("/api/billing/subscriptions/:id/receipt", (c) => {
  const user = c.get("user");
  const sub = one<SubscriptionRow>("SELECT * FROM subscriptions WHERE id = ? AND user_id = ?", Number(c.req.param("id")), user.id);
  if (!sub || sub.paid_cents <= 0) return c.json({ error: "not-found" }, 404);
  const receiptData = {
    id: sub.id, email: user.email, plan: sub.plan, status: sub.status, provider: sub.provider,
    installments: sub.installments, totalCents: sub.total_cents, paidCents: sub.paid_cents,
    createdAt: sub.created_at, cancelledAt: sub.cancelled_at,
  };
  if (c.req.query("format") === "json") {
    return download(JSON.stringify(receiptData, null, 2), `dreviro-receipt-${sub.id}.json`, "application/json");
  }
  return download(formatReceiptText(receiptData), `dreviro-receipt-${sub.id}.txt`, "text/plain; charset=utf-8");
});

function claimWebhookEvent(key: string, provider: string): boolean {
  if (one("SELECT event_key FROM webhook_events WHERE event_key = ?", key)) return false;
  run("INSERT INTO webhook_events (event_key, provider, created_at) VALUES (?, ?, ?)", key, provider, nowIso());
  return true;
}

function activateSubscription(rawRef: string, amountCents: number): void {
  const subId = Number(String(rawRef).split(":")[0]);
  if (!subId || amountCents <= 0) return;
  const sub = one<SubscriptionRow>("SELECT * FROM subscriptions WHERE id = ?", subId);
  if (!sub) return;
  const paid = Math.min(sub.total_cents, sub.paid_cents + amountCents);
  run("UPDATE subscriptions SET paid_cents = ?, status = ? WHERE id = ?",
    paid, paid >= sub.total_cents ? "active" : "partially-paid", subId);
  run("UPDATE users SET plan = ? WHERE id = ?", sub.plan, sub.user_id);
}

app.post("/api/webhooks/stripe", async (c) => {
  const payload = await c.req.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  if (!verifyStripeSignature(payload, c.req.header("stripe-signature"), secret)) return c.json({ error: "bad-signature" }, 400);
  const event = JSON.parse(payload) as { id?: string; type?: string; data?: { object?: { client_reference_id?: string; amount_total?: number } } };
  const eventKey = `stripe:${event.id ?? sha(payload)}`;
  if (!claimWebhookEvent(eventKey, "stripe")) return c.json({ received: true, duplicate: true });
  if (event.type === "checkout.session.completed" && event.data?.object?.client_reference_id) {
    activateSubscription(event.data.object.client_reference_id, event.data.object.amount_total ?? 0);
  }
  return c.json({ received: true });
});

app.post("/api/webhooks/mercadopago", async (c) => {
  const payload = await c.req.text();
  const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET ?? "";
  let body: { id?: string | number; data?: { id?: string }; type?: string } = {};
  try { body = JSON.parse(payload) as typeof body; } catch { return c.json({ error: "bad-payload" }, 400); }
  const dataId = String(body.data?.id ?? c.req.query("data.id") ?? "");
  if (!verifyMercadoPagoSignature(c.req.header("x-signature"), c.req.header("x-request-id"), dataId, secret)) {
    return c.json({ error: "bad-signature" }, 400);
  }
  const eventKey = `mp:${String(body.id ?? dataId ?? sha(payload))}`;
  if (!claimWebhookEvent(eventKey, "mercadopago")) return c.json({ received: true, duplicate: true });
  if (body.type === "payment" && dataId && process.env.MERCADO_PAGO_ACCESS_TOKEN) {
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${dataId}`, {
      headers: { Authorization: `Bearer ${process.env.MERCADO_PAGO_ACCESS_TOKEN}` },
    });
    if (res.ok) {
      const payment = (await res.json()) as { status?: string; external_reference?: string; transaction_amount?: number };
      if (payment.status === "approved" && payment.external_reference) {
        activateSubscription(payment.external_reference, Math.round((payment.transaction_amount ?? 0) * 100));
      }
    }
  }
  return c.json({ received: true });
});

app.get("/api/account/export", (c) => {
  const u = c.get("user");
  const workspaces = all<WorkspaceRow>("SELECT * FROM workspaces WHERE owner_id = ? ORDER BY id", u.id).map(workspaceView);
  const migrations = all<MigrationRow>("SELECT * FROM migrations WHERE owner_id = ? ORDER BY id", u.id).map((m) => {
    const view = migrationView(m);
    return {
      ...view,
      tables: view.tables.map((t) => ({
        ...t,
        records: all<RecordRow>("SELECT * FROM records WHERE table_id = ? ORDER BY id", t.id)
          .map((r) => ({ id: r.id, data: JSON.parse(r.data_json) as RowData, createdAt: r.created_at, updatedAt: r.updated_at })),
      })),
    };
  });
  const subscriptions = all<SubscriptionRow>("SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id", u.id).map((s) => ({
    id: s.id, plan: s.plan, status: s.status, provider: s.provider, installments: s.installments,
    totalCents: s.total_cents, paidCents: s.paid_cents, createdAt: s.created_at, cancelledAt: s.cancelled_at,
  }));
  const backup = {
    product: "Dreviro",
    exportedAt: nowIso(),
    account: { id: u.id, name: u.name, email: u.email, plan: u.plan, createdAt: u.created_at },
    workspaces,
    migrations,
    subscriptions,
  };
  return download(JSON.stringify(backup, null, 2), "dreviro-account-backup.json", "application/json");
});
