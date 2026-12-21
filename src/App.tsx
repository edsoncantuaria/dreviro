import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type Migration, type User, type Workspace } from "./api";
import { AuthScreen, type AuthMode } from "./auth";
import { dict, type Lang } from "./i18n";
import { Landing } from "./landing";
import type { Notify } from "./lib";
import { Shell, type View } from "./shell";
import { Combobox } from "./ui/inputs";
import { Toasts, type ToastMsg } from "./ui/overlay";
import { AccountView, WorkspaceForm } from "./views/account";
import { ExportsView } from "./views/exports";
import { MigrationDetail } from "./views/migrationDetail";
import { MigrationsView } from "./views/migrations";
import { NewMigrationView } from "./views/newMigration";
import { PlansView } from "./views/plans";
import { RecordsView } from "./views/records";

const LANGS = [
  { value: "pt", label: "Português (Brasil)", flag: "/flags/br.svg", code: "PT" },
  { value: "en", label: "English", flag: "/flags/us.svg", code: "EN" },
  { value: "es", label: "Español", flag: "/flags/es.svg", code: "ES" },
];

export default function App() {
  // chaves antigas de localStorage mantidas como leitura de compatibilidade
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("dreviro-lang") ?? localStorage.getItem("datvik-lang") ?? "pt") as Lang);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("dreviro-sidebar") === "1");
  const t = dict[lang];
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [migrations, setMigrations] = useState<Migration[]>([]);
  const [view, setView] = useState<View>("migrations");
  const [detailId, setDetailId] = useState<number | null>(null);
  const [tableId, setTableId] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const resetToken = useMemo(() => new URLSearchParams(window.location.search).get("reset"), []);

  const dismiss = useCallback((id: number) => setToasts((items) => items.filter((i) => i.id !== id)), []);
  const notify: Notify = useCallback((kind, text, action) => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items, { id, kind, text, actionLabel: action?.label, action: action?.run }]);
    setTimeout(() => dismiss(id), 7000);
  }, [dismiss]);

  const refresh = useCallback(async () => {
    const [ws, ms] = await Promise.all([api.workspaces(), api.migrations()]);
    setWorkspaces(ws.workspaces);
    setMigrations(ms.migrations);
  }, []);

  useEffect(() => {
    localStorage.setItem("dreviro-lang", lang);
    document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
    document.title = t.docTitle;
  }, [lang, t.docTitle]);
  useEffect(() => { localStorage.setItem("dreviro-sidebar", collapsed ? "1" : "0"); }, [collapsed]);
  useEffect(() => {
    if (resetToken) { setAuthMode("reset"); return; }
    api.me().then(async (r) => { setUser(r.user); await refresh(); }).catch(() => undefined);
  }, [refresh, resetToken]);

  const langControl = <Combobox compact label={t.language} value={lang} onChange={(v) => setLang(v as Lang)} options={LANGS} />;
  const toastLayer = <Toasts items={toasts} onDismiss={dismiss} closeLabel={t.close} />;

  if (!user) {
    return authMode ? (
      <>
        <AuthScreen t={t} mode={authMode} setMode={setAuthMode} resetToken={resetToken} notify={notify} langControl={langControl}
          onHome={() => setAuthMode(null)}
          onDone={async (u) => { setUser(u); setAuthMode(null); await refresh(); }} />
        {toastLayer}
      </>
    ) : (
      <>
        <Landing t={t} langControl={langControl} onLogin={() => setAuthMode("login")} onStart={() => setAuthMode("register")} />
        {toastLayer}
      </>
    );
  }

  const workspace = workspaces[0];
  const usage = migrations.filter((m) => m.status !== "cancelled").length;
  const detail = migrations.find((m) => m.id === detailId);
  const openRecords = (id: number) => { setTableId(id); setView("records"); };
  const go = (v: View) => { setView(v); if (v !== "migrations") setDetailId(null); };
  const logout = async () => { await api.logout(); setUser(null); setWorkspaces([]); setMigrations([]); setDetailId(null); setView("migrations"); };

  let body;
  if (!workspace) {
    body = (
      <div className="page onboarding">
        <header className="page-head"><div><h1>{t.welcome}</h1><p className="muted">{t.welcomeHelp}</p></div></header>
        <WorkspaceForm t={t} onSaved={refresh} />
      </div>
    );
  } else if (view === "new") {
    body = <NewMigrationView t={t} workspace={workspace} notify={notify} onUpgrade={() => go("plans")}
      onMigrated={async (id) => { await refresh(); setDetailId(id); setView("migrations"); }} />;
  } else if (view === "records") {
    body = <RecordsView t={t} migrations={migrations} tableId={tableId} onTable={setTableId} notify={notify} onNew={() => go("new")} />;
  } else if (view === "exports") {
    body = <ExportsView t={t} migrations={migrations} notify={notify} onNew={() => go("new")} />;
  } else if (view === "plans") {
    body = <PlansView t={t} currentPlan={user.plan} usage={usage} notify={notify} />;
  } else if (view === "account") {
    body = <AccountView t={t} user={user} workspace={workspace} langControl={langControl} onSaved={refresh} onLogout={logout} notify={notify} />;
  } else if (detail) {
    body = <MigrationDetail t={t} lang={lang} migration={detail} notify={notify} onBack={() => setDetailId(null)}
      onChanged={refresh} onOpenRecords={openRecords} />;
  } else {
    body = <MigrationsView t={t} lang={lang} migrations={migrations} notify={notify} onOpen={setDetailId} onNew={() => go("new")} onChanged={refresh} />;
  }

  return (
    <>
      <Shell t={t} view={view} setView={go} collapsed={collapsed} setCollapsed={setCollapsed} workspace={workspace}>{body}</Shell>
      {toastLayer}
    </>
  );
}
