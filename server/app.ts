import { Hono, type Context, type Next } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { db, one, all, run, nowIso, type UserRow, type WorkspaceRow, type ImportRow, type MigrationRow, type TableRow, type RecordRow, type SubscriptionRow } from "./db.js";
import { parseAccessFile, type ParsedDatabase } from "./access.js";
import { sendResetEmail, smtpConfigured, createStripeCheckout, createMercadoPagoCheckout, verifyStripeSignature, verifyMercadoPagoSignature } from "./providers.js";
import { PLANS, planById, validateCell, coerceCell, tableToCsv, tableToSql, detectImageMime, checkoutAmountCents, type ColumnDef, type RowData } from "../shared/core.js";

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
function rateLimit(c: Context, key: string, max = 20): boolean {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.reset < now) { hits.set(key, { count: 1, reset: now + 60_000 }); return true; }
  entry.count += 1;
  return entry.count <= max;
}

async function requireUser(c: Context<Env>, next: Next): Promise<Response | void> {
  const token = getCookie(c, "datvik_session");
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
  setCookie(c, "datvik_session", token, { httpOnly: true, sameSite: "Lax", path: "/", maxAge: 30 * 24 * 3600 });
}

const publicUser = (u: UserRow) => ({ id: u.id, name: u.name, email: u.email, plan: u.plan });

app.get("/api/health", (c) => c.json({ ok: true, service: "datvik" }));
app.get("/api/plans", (c) => c.json({ plans: PLANS }));

app.post("/api/auth/register", async (c) => {
  if (!rateLimit(c, `reg:${c.req.header("x-forwarded-for") ?? "local"}`)) return c.json({ error: "rate-limited" }, 429);
  const body = await c.req.json<{ name?: string; email?: string; password?: string }>().catch((): { name?: string; email?: string; password?: string } => ({}));
  const name = (body.name ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 8) {
    return c.json({ error: "invalid-input" }, 400);
  }
  if (one("SELECT id FROM users WHERE email = ?", email)) return c.json({ error: "email-taken" }, 409);
  const id = run("INSERT INTO users (name, email, pass_hash, created_at) VALUES (?, ?, ?, ?)",
    name, email, hashPassword(password), nowIso());
  startSession(c, id);
  return c.json({ user: publicUser(one<UserRow>("SELECT * FROM users WHERE id = ?", id)!) }, 201);
});

app.post("/api/auth/login", async (c) => {
  if (!rateLimit(c, `login:${c.req.header("x-forwarded-for") ?? "local"}`)) return c.json({ error: "rate-limited" }, 429);
  const body = await c.req.json<{ email?: string; password?: string }>().catch((): { email?: string; password?: string } => ({}));
  const user = one<UserRow>("SELECT * FROM users WHERE email = ?", (body.email ?? "").trim().toLowerCase());
  if (!user || !checkPassword(body.password ?? "", user.pass_hash)) return c.json({ error: "bad-credentials" }, 401);
  startSession(c, user.id);
  return c.json({ user: publicUser(user) });
});

app.post("/api/auth/logout", (c) => {
  const token = getCookie(c, "datvik_session");
  if (token) run("DELETE FROM sessions WHERE token_hash = ?", sha(token));
  deleteCookie(c, "datvik_session", { path: "/" });
  return c.json({ ok: true });
});

app.post("/api/auth/forgot", async (c) => {
  if (!rateLimit(c, `forgot:${c.req.header("x-forwarded-for") ?? "local"}`, 5)) return c.json({ error: "rate-limited" }, 429);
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

app.use("/api/workspaces/*", requireUser);
app.use("/api/workspaces", requireUser);
app.use("/api/imports/*", requireUser);
app.use("/api/imports", requireUser);
app.use("/api/migrations/*", requireUser);
app.use("/api/migrations", requireUser);
app.use("/api/tables/*", requireUser);
app.use("/api/billing/*", requireUser);
app.use("/api/me", requireUser);
app.use("/api/sample", requireUser);

app.get("/api/me", (c) => c.json({ user: publicUser(c.get("user")) }));

function workspaceView(w: WorkspaceRow) {
  return { id: w.id, name: w.name, hasLogo: Boolean(w.logo), createdAt: w.created_at };
}

app.get("/api/workspaces", (c) => {
  const rows = all<WorkspaceRow>("SELECT * FROM workspaces WHERE owner_id = ? ORDER BY id", c.get("user").id);
  return c.json({ workspaces: rows.map(workspaceView) });
});

async function readLogo(form: FormData): Promise<{ mime: string; bytes: Uint8Array } | null | "invalid"> {
  const file = form.get("logo");
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > 2 * 1024 * 1024) return "invalid";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectImageMime(bytes);
  return mime ? { mime, bytes } : "invalid";
}

app.post("/api/workspaces", async (c) => {
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: "invalid-input" }, 400);
  const name = String(form.get("name") ?? "").trim();
  if (!name) return c.json({ error: "invalid-input" }, 400);
  const logo = await readLogo(form);
  if (logo === "invalid") return c.json({ error: "invalid-logo" }, 400);
  const id = run("INSERT INTO workspaces (owner_id, name, logo_mime, logo, created_at) VALUES (?, ?, ?, ?, ?)",
    c.get("user").id, name, logo?.mime ?? null, logo?.bytes ?? null, nowIso());
  return c.json({ workspace: workspaceView(one<WorkspaceRow>("SELECT * FROM workspaces WHERE id = ?", id)!) }, 201);
});

function ownedWorkspace(c: Context<Env>, id: number): WorkspaceRow | undefined {
  return one<WorkspaceRow>("SELECT * FROM workspaces WHERE id = ? AND owner_id = ?", id, c.get("user").id);
}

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

app.post("/api/imports", async (c) => {
  const user = c.get("user");
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: "invalid-input" }, 400);
  const ws = ownedWorkspace(c, Number(form.get("workspaceId")));
  if (!ws) return c.json({ error: "not-found" }, 404);
  const file = form.get("file");
  if (!(file instanceof File)) return c.json({ error: "invalid-input" }, 400);
  if (!/\.(mdb|accdb)$/i.test(file.name)) return c.json({ error: "invalid-extension" }, 400);
  const plan = planById(user.plan);
  if (file.size > plan.maxFileMb * 1024 * 1024) return c.json({ error: "file-too-large", limitMb: plan.maxFileMb }, 413);
  const password = String(form.get("password") ?? "") || undefined;
  let parsed: ParsedDatabase;
  try {
    parsed = parseAccessFile(Buffer.from(await file.arrayBuffer()), password);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "invalid-file" }, 422);
  }
  if (parsed.tables.length > plan.maxTables) return c.json({ error: "too-many-tables", limit: plan.maxTables }, 413);
  const id = run("INSERT INTO imports (workspace_id, owner_id, filename, size, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ws.id, user.id, file.name, file.size, JSON.stringify(parsed), nowIso());
  return c.json({
    importId: id, filename: file.name, size: file.size, warnings: parsed.warnings,
    tables: parsed.tables.map((t) => ({ name: t.name, columns: t.columns, rowCount: t.rowCount, preview: t.preview })),
  }, 201);
});

app.post("/api/imports/:id/migrate", (c) => {
  const user = c.get("user");
  const imp = one<ImportRow>("SELECT * FROM imports WHERE id = ? AND owner_id = ?", Number(c.req.param("id")), user.id);
  if (!imp) return c.json({ error: "not-found" }, 404);
  if (imp.status === "migrated") return c.json({ error: "already-migrated" }, 409);
  const plan = planById(user.plan);
  const count = one<{ n: number }>("SELECT COUNT(*) AS n FROM migrations WHERE owner_id = ?", user.id)?.n ?? 0;
  if (count >= plan.maxMigrations) return c.json({ error: "migration-limit", limit: plan.maxMigrations }, 403);
  const parsed = JSON.parse(imp.payload_json) as ParsedDatabase;
  let totalRows = 0;
  const reportTables: { name: string; rows: number; columns: number; warnings: string[] }[] = [];
  const migrationId = run("INSERT INTO migrations (workspace_id, owner_id, filename, report_json, created_at) VALUES (?, ?, ?, '{}', ?)",
    imp.workspace_id, user.id, imp.filename, nowIso());
  const insertRecord = db.prepare("INSERT INTO records (table_id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?)");
  db.exec("BEGIN");
  try {
    for (const t of parsed.tables) {
      const tableId = run("INSERT INTO migration_tables (migration_id, name, columns_json) VALUES (?, ?, ?)",
        migrationId, t.name, JSON.stringify(t.columns));
      const rows = t.rows.slice(0, plan.maxRowsPerTable);
      for (const r of rows) insertRecord.run(tableId, JSON.stringify(r), nowIso(), nowIso());
      totalRows += rows.length;
      reportTables.push({
        name: t.name, rows: rows.length, columns: t.columns.length,
        warnings: t.columns.filter((col) => col.warning).map((col) => `${col.name}: ${col.warning}`),
      });
    }
    db.exec("COMMIT");
  } catch {
    db.exec("ROLLBACK");
    return c.json({ error: "migrate-failed" }, 500);
  }
  const report = { filename: imp.filename, migratedAt: nowIso(), totalRows, tables: reportTables, warnings: parsed.warnings };
  run("UPDATE migrations SET report_json = ? WHERE id = ?", JSON.stringify(report), migrationId);
  run("UPDATE imports SET status = 'migrated' WHERE id = ?", imp.id);
  return c.json({ migrationId, report }, 201);
});

function migrationView(m: MigrationRow) {
  const tables = all<TableRow>("SELECT * FROM migration_tables WHERE migration_id = ? ORDER BY id", m.id);
  return {
    id: m.id, workspaceId: m.workspace_id, filename: m.filename, createdAt: m.created_at,
    report: JSON.parse(m.report_json) as unknown,
    tables: tables.map((t) => ({
      id: t.id, name: t.name, columns: JSON.parse(t.columns_json) as ColumnDef[],
      rowCount: one<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE table_id = ?", t.id)?.n ?? 0,
    })),
  };
}

app.get("/api/migrations", (c) => {
  const rows = all<MigrationRow>("SELECT * FROM migrations WHERE owner_id = ? ORDER BY id DESC", c.get("user").id);
  return c.json({ migrations: rows.map(migrationView) });
});

function ownedMigration(c: Context<Env>, id: number): MigrationRow | undefined {
  return one<MigrationRow>("SELECT * FROM migrations WHERE id = ? AND owner_id = ?", id, c.get("user").id);
}
function ownedTable(c: Context<Env>, id: number): (TableRow & { migration_id: number }) | undefined {
  return one<TableRow>(
    `SELECT t.* FROM migration_tables t JOIN migrations m ON m.id = t.migration_id
     WHERE t.id = ? AND m.owner_id = ?`, id, c.get("user").id);
}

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
    return download(body, "datvik-migration.sql", "application/sql");
  }
  if (format === "csv") {
    const body = data.map((t) => `# ${t.name}\n${tableToCsv(t.columns, t.rows)}`).join("\n");
    return download(body, "datvik-migration.csv", "text/csv");
  }
  return download(JSON.stringify(Object.fromEntries(data.map((t) => [t.name, t.rows])), null, 2),
    "datvik-migration.json", "application/json");
});

function download(body: string, filename: string, type: string): Response {
  return new Response(body, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${filename}"` } });
}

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
  const total = rows.length;
  return c.json({ records: rows.slice((page - 1) * perPage, page * perPage), total, page, perPage, columns, name: t.name });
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

app.post("/api/tables/:id/records", async (c) => {
  const t = ownedTable(c, Number(c.req.param("id")));
  if (!t) return c.json({ error: "not-found" }, 404);
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const result = validatedData(JSON.parse(t.columns_json) as ColumnDef[], body);
  if ("error" in result) return c.json(result, 400);
  const id = run("INSERT INTO records (table_id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?)",
    t.id, JSON.stringify(result.data), nowIso(), nowIso());
  return c.json({ id, data: result.data }, 201);
});

app.patch("/api/tables/:id/records/:recordId", async (c) => {
  const t = ownedTable(c, Number(c.req.param("id")));
  if (!t) return c.json({ error: "not-found" }, 404);
  const record = one<RecordRow>("SELECT * FROM records WHERE id = ? AND table_id = ?",
    Number(c.req.param("recordId")), t.id);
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
  run("DELETE FROM records WHERE id = ? AND table_id = ?", Number(c.req.param("recordId")), t.id);
  return c.json({ ok: true });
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
      totalCents: s.total_cents, paidCents: s.paid_cents, createdAt: s.created_at,
    })),
  });
});

app.post("/api/billing/checkout", async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{ plan?: string; provider?: string; installments?: number; payPercent?: number }>().catch((): { plan?: string; provider?: string; installments?: number; payPercent?: number } => ({}));
  const plan = PLANS.find((p) => p.id === body.plan && p.priceCents > 0);
  const installments = Math.trunc(body.installments ?? 1);
  const payPercent = body.payPercent ?? 100;
  if (!plan || installments < 1 || installments > 12 || (payPercent !== 50 && payPercent !== 100)) {
    return c.json({ error: "invalid-input" }, 400);
  }
  const amount = checkoutAmountCents(plan.priceCents, payPercent);
  const subId = run(
    "INSERT INTO subscriptions (user_id, plan, status, provider, installments, total_cents, created_at) VALUES (?, ?, 'pending', ?, ?, ?, ?)",
    user.id, plan.id, body.provider ?? "", installments, plan.priceCents, nowIso());
  try {
    const input = { planName: plan.id, amountCents: amount, installments, email: user.email, reference: String(subId) };
    const url = body.provider === "stripe" ? await createStripeCheckout(input)
      : body.provider === "mercadopago" ? await createMercadoPagoCheckout(input)
      : null;
    if (!url) return c.json({ error: "invalid-input" }, 400);
    return c.json({ url, subscriptionId: subId, amountCents: amount });
  } catch (e) {
    run("UPDATE subscriptions SET status = 'failed' WHERE id = ?", subId);
    const msg = e instanceof Error ? e.message : "provider-error";
    return c.json({ error: msg === "provider-not-configured" ? msg : "provider-error", detail: msg }, msg === "provider-not-configured" ? 503 : 502);
  }
});

function activateSubscription(subId: number, amountCents: number): void {
  const sub = one<SubscriptionRow>("SELECT * FROM subscriptions WHERE id = ?", subId);
  if (!sub) return;
  const paid = sub.paid_cents + amountCents;
  run("UPDATE subscriptions SET paid_cents = ?, status = ? WHERE id = ?",
    paid, paid >= sub.total_cents ? "active" : "partially-paid", subId);
  run("UPDATE users SET plan = ? WHERE id = ?", sub.plan, sub.user_id);
}

app.post("/api/webhooks/stripe", async (c) => {
  const payload = await c.req.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  if (!verifyStripeSignature(payload, c.req.header("stripe-signature"), secret)) {
    return c.json({ error: "bad-signature" }, 400);
  }
  const event = JSON.parse(payload) as { type?: string; data?: { object?: { client_reference_id?: string; amount_total?: number } } };
  if (event.type === "checkout.session.completed") {
    const ref = Number(event.data?.object?.client_reference_id);
    if (ref) activateSubscription(ref, event.data?.object?.amount_total ?? 0);
  }
  return c.json({ received: true });
});

app.post("/api/webhooks/mercadopago", async (c) => {
  const payload = await c.req.text();
  const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET ?? "";
  let body: { data?: { id?: string }; type?: string } = {};
  try { body = JSON.parse(payload) as typeof body; } catch { return c.json({ error: "bad-payload" }, 400); }
  const dataId = body.data?.id ?? c.req.query("data.id") ?? "";
  if (!verifyMercadoPagoSignature(c.req.header("x-signature"), c.req.header("x-request-id"), String(dataId), secret)) {
    return c.json({ error: "bad-signature" }, 400);
  }
  if (body.type === "payment" && dataId && process.env.MERCADO_PAGO_ACCESS_TOKEN) {
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${dataId}`, {
      headers: { Authorization: `Bearer ${process.env.MERCADO_PAGO_ACCESS_TOKEN}` },
    });
    if (res.ok) {
      const payment = (await res.json()) as { status?: string; external_reference?: string; transaction_amount?: number };
      if (payment.status === "approved" && payment.external_reference) {
        activateSubscription(Number(payment.external_reference), Math.round((payment.transaction_amount ?? 0) * 100));
      }
    }
  }
  return c.json({ received: true });
});
