import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type Migration, type User, type Workspace } from "./api";
import { FileButton, Menu, Modal, Select, Toasts, type ToastMsg } from "./components";
import { dict, type Lang } from "./i18n";
import { BillingView, ImportView, PlansView, ReportView, TableView, errorText, type Notify } from "./views";

type View = "sheet" | "import" | "table" | "report" | "plans" | "account";
type AuthMode = "login" | "register" | "forgot" | "reset";
const NAV_ICON: Record<View, string> = {
  sheet: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  import: '<path d="M12 16V4m0 0l-4 4m4-4l4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  table: '<ellipse cx="12" cy="5.5" rx="8" ry="2.5"/><path d="M4 5.5v13c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-13"/><path d="M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5"/>',
  report: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 13h5M10 17h5"/>',
  plans: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>',
  account: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.3 3.1-5 7-5s7 1.7 7 5"/>',
};
function NavIcon({ view }: { view: View }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: NAV_ICON[view] }} />
  );
}


const TYPE_ROWS: [string, string, string][] = [
  ["Texto / Text", "text", "—"],
  ["Memo / Long Text", "longtext", "—"],
  ["Número / Number", "integer / number", "—"],
  ["Moeda / Currency", "money", "—"],
  ["Data/Hora / Date/Time", "date", "—"],
  ["Sim/Não / Yes/No", "boolean", "—"],
  ["Anexo / OLE Object", "binary", "!"],
];


const DEMO_TABLES = [
  { name: "Clientes", cols: ["Nome", "Cidade", "Saldo", "Ativo"], rows: [
    ["Padaria Central", "São Paulo", "R$ 1.240,00", "Sim"],
    ["Oficina do Bairro", "Campinas", "R$ 860,50", "Sim"],
    ["Papelaria Sul", "Curitiba", "R$ 0,00", "Não"],
  ]},
  { name: "Pedidos", cols: ["Número", "Cliente", "Total", "Entregue"], rows: [
    ["1042", "Padaria Central", "R$ 380,00", "Sim"],
    ["1043", "Oficina do Bairro", "R$ 1.120,00", "Não"],
    ["1044", "Papelaria Sul", "R$ 95,90", "Sim"],
  ]},
  { name: "Produtos", cols: ["Código", "Descrição", "Preço", "Estoque"], rows: [
    ["A-01", "Parafuso sextavado", "R$ 0,80", "1.240"],
    ["A-02", "Porca travante", "R$ 0,45", "860"],
    ["B-10", "Caixa organizadora", "R$ 34,90", "42"],
  ]},
] as const;

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("datvik-lang") as Lang) || "pt");
  const t = dict[lang];
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [migrations, setMigrations] = useState<Migration[]>([]);
  const [view, setView] = useState<View>("sheet");
  const [migrationId, setMigrationId] = useState<number | null>(null);
  const [tableId, setTableId] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const resetToken = useMemo(() => new URLSearchParams(window.location.search).get("reset"), []);

  const notify: Notify = useCallback((kind, text, action) => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items, { id, kind, text, actionLabel: action?.label, action: action?.run }]);
    setTimeout(() => setToasts((items) => items.filter((i) => i.id !== id)), 6000);
  }, []);
  const [sheetQuery, setSheetQuery] = useState("");
  const [onlyWarnings, setOnlyWarnings] = useState(false);
  const [detailTableId, setDetailTableId] = useState<number | null>(null);
  const [demoTab, setDemoTab] = useState(0);

  const refresh = useCallback(async () => {
    const [ws, ms] = await Promise.all([api.workspaces(), api.migrations()]);
    setWorkspaces(ws.workspaces);
    setMigrations(ms.migrations);
    if (ms.migrations[0]) setMigrationId((cur) => cur ?? ms.migrations[0]!.id);
  }, []);

  useEffect(() => {
    localStorage.setItem("datvik-lang", lang);
    document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
  }, [lang]);

  useEffect(() => {
    if (resetToken) { setAuthMode("reset"); return; }
    api.me().then(async (r) => { setUser(r.user); await refresh(); }).catch(() => undefined);
  }, [refresh, resetToken]);

  const migration = migrations.find((m) => m.id === migrationId) ?? migrations[0];
  const table = migration?.tables.find((tb) => tb.id === tableId) ?? migration?.tables[0];
  const workspace = workspaces[0];

  const langSelect = (
    <Select label={t.language} value={lang} onChange={(v) => setLang(v as Lang)}
      options={[
        { value: "pt", label: "Português (Brasil)", flag: "/flags/br.svg", code: "PT" },
        { value: "en", label: "English", flag: "/flags/us.svg", code: "EN" },
        { value: "es", label: "Español", flag: "/flags/es.svg", code: "ES" },
      ]} />
  );

  if (!user) {
    return (
      <div className="landing">
        <div className="landing-inner">
          <header className="landing-top">
            <div className="brand">
              <img src="/favicon.svg" alt="" />
              <span>Datvik<small>{t.tagline}</small></span>
            </div>
            <span className="spacer" />
            {langSelect}
            <button type="button" className="btn btn-outline-light" onClick={() => setAuthMode("login")}>{t.enter}</button>
          </header>

          {authMode ? (
            <AuthCard t={t} mode={authMode} setMode={setAuthMode} resetToken={resetToken}
              onDone={async (u) => { setUser(u); setAuthMode(null); await refresh(); }} notify={notify} />
          ) : (
            <>
              <section className="hero">
                <h1>{t.heroTitle}</h1>
                <p>{t.heroSub}</p>
                <div className="hero-actions">
                  <button type="button" className="btn btn-amber" onClick={() => setAuthMode("register")}>{t.start}</button>
                  <button type="button" className="btn btn-outline-light" onClick={() => setAuthMode("login")}>{t.enter}</button>
                </div>
              </section>

              <div className="binder">
                <div className="binder-tabs" role="tablist" aria-label="Tabelas de exemplo">
                  {DEMO_TABLES.map((tb, i) => (
                    <button key={tb.name} type="button" role="tab" aria-selected={demoTab === i}
                      className={demoTab === i ? "binder-tab active" : "binder-tab"}
                      onClick={() => setDemoTab(i)}>{tb.name}</button>
                  ))}
                </div>
                <div className="sheet" key={DEMO_TABLES[demoTab]!.name}>
                  <h2>{DEMO_TABLES[demoTab]!.name} <span className="tag tag-warn">exemplo</span></h2>
                  <p className="sheet-sub">.accdb → web · {t.migrated.toLowerCase()}</p>
                  <div className="data-wrap" style={{ marginTop: 16 }}>
                    <table className="data">
                      <thead><tr>
                        {DEMO_TABLES[demoTab]!.cols.map((c) => (
                          <th key={c} className={c === "Saldo" || c === "Total" || c === "Preço" ? "num" : undefined}>{c}</th>
                        ))}
                      </tr></thead>
                      <tbody>
                        {DEMO_TABLES[demoTab]!.rows.map((r) => (
                          <tr key={r[0]}>
                            <td>{r[0]}</td><td>{r[1]}</td><td className="num">{r[2]}</td>
                            <td>{r[3] === "Sim" || r[3] === "Não"
                              ? <span className={r[3] === "Sim" ? "tag tag-ok" : "tag tag-type"}>{r[3] === "Sim" ? t.yes : t.no}</span>
                              : r[3]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="sheet-exports">CSV · JSON · SQL</p>
                </div>
              </div>

              <section className="block">
                <h2>{t.howTitle}</h2>
                <div className="steps">
                  <div className="step"><b>01</b><h3>{t.step1}</h3><p>{t.step1d}</p></div>
                  <div className="step"><b>02</b><h3>{t.step2}</h3><p>{t.step2d}</p></div>
                  <div className="step"><b>03</b><h3>{t.step3}</h3><p>{t.step3d}</p></div>
                </div>
              </section>

              <section className="block">
                <h2>{t.mappingTitle}</h2>
                <div className="map-wrap"><table className="map-table">
                  <thead><tr><th>{t.accessType}</th><th>{t.webType}</th><th>{t.note}</th></tr></thead>
                  <tbody>
                    {TYPE_ROWS.map(([a, w, n]) => (
                      <tr key={a}><td>{a}</td><td><span className="tag tag-type">{w}</span></td>
                        <td>{n === "!" ? <span className="tag tag-warn">{t.binaryNote}</span> : n}</td></tr>
                    ))}
                  </tbody>
                </table></div>
              </section>

              <section className="block">
                <h2>{t.plansTitle}</h2>
                <PlansView t={t} onChoose={() => setAuthMode("register")} />
              </section>
            </>
          )}
        </div>
        <Toasts items={toasts} onDismiss={(id) => setToasts((items) => items.filter((i) => i.id !== id))} />
      </div>
    );
  }

  const navItems: { view: View; label: string }[] = [
    { view: "sheet", label: t.sheet },
    { view: "report", label: t.report },
    { view: "plans", label: t.plans },
    { view: "account", label: t.account },
  ];

  return (
    <div className="app">
      <aside className="app-tabs">
        <div className="app-brand"><img src="/favicon.svg" alt="" /> Datvik</div>
        {workspace && (
          <div className="ws-chip">
            {workspace.hasLogo
              ? <img src={`/api/workspaces/${workspace.id}/logo`} alt="" />
              : <span className="ws-initial" aria-hidden="true">{workspace.name.slice(0, 1).toUpperCase()}</span>}
            <span>{workspace.name}</span>
          </div>
        )}
        {navItems.map((item) => (
          <button key={item.view} type="button"
            className={view === item.view ? "tab-btn active" : "tab-btn"}
            onClick={() => setView(item.view)}><NavIcon view={item.view} />{item.label}</button>
        ))}
      </aside>

      <main className="app-main">
        <div className="app-sheet" key={`${view}-${table?.id ?? ""}-${migration?.id ?? ""}`}>
          {!workspace ? (
            <WorkspaceForm t={t} onSaved={refresh} />
          ) : view === "import" ? (
            <ImportView t={t} workspace={workspace} notify={notify}
              onViewSheet={() => setView("sheet")}
              onMigrated={async () => { await refresh(); setView("report"); }} />
          ) : view === "table" && table ? (
            <TableView t={t} table={table} notify={notify} />
          ) : view === "report" && migration ? (
            <ReportView t={t} migration={migration} notify={notify}
              onOpenTable={(name) => { const tb = migration.tables.find((x) => x.name === name); if (tb) { setTableId(tb.id); setView("table"); } }} />
          ) : view === "plans" ? (
            <BillingView t={t} currentPlan={user.plan} />
          ) : view === "account" ? (
            <div>
              <h1>{t.account}</h1>
              <p className="sheet-sub" style={{ margin: "8px 0 22px" }}>{user.name} · {user.email} · {user.plan}</p>
              <div style={{ maxWidth: 220, marginBottom: 22 }}>{langSelect}</div>
              <WorkspaceForm t={t} onSaved={refresh} existing={workspace} />
              <button type="button" className="btn btn-ghost" style={{ marginTop: 26 }}
                onClick={async () => { await api.logout(); setUser(null); setWorkspaces([]); setMigrations([]); }}>
                {t.logout}
              </button>
            </div>
          ) : migration ? (
            <div>
              <div className="sheet-head">
                <div>
                  <h1>{t.sheet}</h1>
                  <p className="sheet-sub">{migration.filename} · {t.originDest} · {new Date(migration.createdAt).toLocaleString(lang, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                </div>
                <span className="spacer" />
                <button type="button" className="btn btn-amber" onClick={() => setView("import")}>{t.importTitle}</button>
              </div>
              <div className="toolbar clean-toolbar">
                <input className="input search-box" type="search" placeholder={t.searchTables}
                  aria-label={t.searchTables} value={sheetQuery}
                  onChange={(e) => setSheetQuery(e.target.value)} />
                <button type="button" className={onlyWarnings ? "chip-filter" : "chip-filter active"}
                  aria-pressed={!onlyWarnings} onClick={() => setOnlyWarnings(false)}>{t.allTables} · {migration.tables.length}</button>
                <button type="button" className={onlyWarnings ? "chip-filter active" : "chip-filter"}
                  aria-pressed={onlyWarnings} onClick={() => setOnlyWarnings(true)}>
                  {t.withWarnings} · {migration.tables.filter((tb) => tb.columns.some((c) => c.warning)).length}
                </button>
              </div>
              {migrations.length > 1 && (
                <div className="toolbar">
                  <Select label={t.sheet} value={String(migration.id)}
                    onChange={(v) => { setMigrationId(Number(v)); setTableId(null); }}
                    options={migrations.map((m) => ({ value: String(m.id), label: `${m.filename} — ${new Date(m.createdAt).toLocaleDateString()}` }))} />
                </div>
              )}
              <div className="data-wrap">
                <table className="data">
                  <thead><tr>
                    <th><button type="button">{t.tables}</button></th>
                    <th className="num"><button type="button">{t.records}</button></th>
                    <th className="num"><button type="button">{t.fields}</button></th>
                    <th><button type="button">{t.note}</button></th>
                  </tr></thead>
                  <tbody>
                    {migration.tables
                      .filter((tb) => (!onlyWarnings || tb.columns.some((c) => c.warning))
                        && tb.name.toLowerCase().includes(sheetQuery.trim().toLowerCase()))
                      .map((tb) => (
                      <tr key={tb.id}>
                        <td><button type="button" className="link-btn"
                          onClick={() => { setTableId(tb.id); setView("table"); }}>{tb.name}</button></td>
                        <td className="num">{tb.rowCount}</td>
                        <td className="num">{tb.columns.length}</td>
                        <td>{tb.columns.some((c) => c.warning)
                          ? <span className="tag tag-warn">{t.warning}</span>
                          : <span className="tag tag-ok">{t.migrated}</span>}
                          <Menu label={`${t.actions} ${tb.name}`} items={[
                            { label: t.openTable, onClick: () => { setTableId(tb.id); setView("table"); } },
                            { label: t.fieldsAndWarnings, onClick: () => setDetailTableId(tb.id) },
                          ]} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {detailTableId !== null && (() => {
                const tb = migration.tables.find((x) => x.id === detailTableId);
                if (!tb) return null;
                return (
                  <Modal heading={`${tb.name} · ${t.fieldsAndWarnings}`}
                    onClose={() => setDetailTableId(null)} closeLabel={t.close}>
                    <p className="sheet-sub">{migration.filename} · {t.originDest} · {tb.rowCount} {t.records}</p>
                    <ul className="field-list">
                      {tb.columns.map((c) => (
                        <li key={c.name}><strong>{c.name}</strong>
                          <span className="tag tag-type">{c.accessType} → {c.webType}</span>
                          {c.warning && <span className="tag tag-warn">{c.warning}</span>}</li>
                      ))}
                    </ul>
                    <div className="modal-actions">
                      <button type="button" className="btn btn-ghost" onClick={() => setDetailTableId(null)}>{t.close}</button>
                      <button type="button" className="btn btn-amber"
                        onClick={() => { setTableId(tb.id); setDetailTableId(null); setView("table"); }}>{t.openTable}</button>
                    </div>
                  </Modal>
                );
              })()}
            </div>
          ) : (
            <div className="empty">
              <h2>{t.emptySheet}</h2>
              <p>{t.emptySheetD}</p>
              <button type="button" className="btn btn-amber" style={{ marginTop: 20 }}
                onClick={() => setView("import")}>{t.importTitle}</button>
            </div>
          )}
        </div>
      </main>

      <nav className="bottom-bar" aria-label="Datvik">
        {navItems.map((item) => (
          <button key={item.view} type="button" className={view === item.view ? "active" : ""}
            onClick={() => setView(item.view)}><NavIcon view={item.view} />{item.label}</button>
        ))}
      </nav>
      <Toasts items={toasts} onDismiss={(id) => setToasts((items) => items.filter((i) => i.id !== id))} />
    </div>
  );
}

function AuthCard({ t, mode, setMode, resetToken, onDone, notify }: {
  t: typeof dict.pt; mode: AuthMode; setMode: (m: AuthMode | null) => void;
  resetToken: string | null; onDone: (u: User) => void; notify: Notify;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true); setError("");
    try {
      if (mode === "register") onDone((await api.register(name, email, password)).user);
      else if (mode === "login") onDone((await api.login(email, password)).user);
      else if (mode === "forgot") { await api.forgot(email); notify("ok", t.sendReset); setMode("login"); }
      else if (mode === "reset" && resetToken) {
        await api.reset(resetToken, password);
        notify("ok", t.resetDone);
        window.history.replaceState(null, "", "/");
        setMode("login");
      }
    } catch (e) { setError(errorText(t, e)); } finally { setBusy(false); }
  };

  const title = mode === "register" ? t.register : mode === "forgot" ? t.forgot
    : mode === "reset" ? t.newPassword : t.login;
  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <h1>{title}</h1>
        <p className="sheet-sub" style={{ marginBottom: 20 }}>Datvik — {t.tagline}</p>
        {error && <p className="form-error" role="alert">× {error}</p>}
        {mode === "register" && (
          <label className="field">{t.name}
            <input className="input" value={name} autoComplete="name" required onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        {mode !== "reset" && (
          <label className="field">{t.email}
            <input className="input" type="email" value={email} autoComplete="email" required onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {mode !== "forgot" && (
          <label className="field">{mode === "reset" ? t.newPassword : t.password}
            <input className="input" type="password" value={password} required minLength={8}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        <button type="submit" className="btn btn-amber" disabled={busy} style={{ width: "100%", justifyContent: "center" }}>
          {mode === "forgot" ? t.sendReset : title}
        </button>
        <div className="auth-switch">
          {mode !== "login" && <button type="button" className="link-btn" onClick={() => setMode("login")}>{t.backToLogin}</button>}
          {mode === "login" && <button type="button" className="link-btn" onClick={() => setMode("register")}>{t.register}</button>}
          {mode === "login" && <button type="button" className="link-btn" onClick={() => setMode("forgot")}>{t.forgot}</button>}
          <button type="button" className="link-btn" onClick={() => setMode(null)}>Datvik</button>
        </div>
      </form>
    </div>
  );
}

function WorkspaceForm({ t, onSaved, existing }: {
  t: typeof dict.pt; onSaved: () => Promise<void>; existing?: Workspace;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [logo, setLogo] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [error, setError] = useState("");

  const pick = (f: File) => {
    setLogo(f); setRemoveLogo(false);
    setPreview(URL.createObjectURL(f));
  };

  const save = async () => {
    setError("");
    const form = new FormData();
    form.set("name", name);
    if (logo) form.set("logo", logo);
    if (removeLogo) form.set("removeLogo", "1");
    try {
      if (existing) await api.updateWorkspace(existing.id, form);
      else await api.createWorkspace(form);
      await onSaved();
    } catch (e) { setError(errorText(t, e)); }
  };

  return (
    <div style={{ maxWidth: 520 }}>
      <h1>{existing ? t.workspace : t.createWorkspace}</h1>
      {error && <p className="form-error" role="alert" style={{ marginTop: 14 }}>× {error}</p>}
      <label className="field" style={{ marginTop: 18 }}>{t.workspaceName}
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="field" style={{ fontWeight: 600 }}>{t.logo}</p>
      {(preview || (existing?.hasLogo && !removeLogo)) && (
        <img className="logo-preview" alt={t.logo}
          src={preview ?? `/api/workspaces/${existing!.id}/logo`} style={{ marginBottom: 12 }} />
      )}
      <div className="file-btn-wrap">
        <FileButton label={t.chooseLogo} accept="image/png,image/jpeg,image/gif,image/webp"
          fileName={logo?.name} onFile={pick} />
        {(existing?.hasLogo || logo) && !removeLogo && (
          <button type="button" className="btn btn-ghost"
            onClick={() => { setRemoveLogo(true); setLogo(null); setPreview(null); }}>{t.removeLogo}</button>
        )}
      </div>
      <button type="button" className="btn btn-amber" style={{ marginTop: 22 }} disabled={!name.trim()} onClick={save}>
        {existing ? t.save : t.createWorkspace}
      </button>
    </div>
  );
}
