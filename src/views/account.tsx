import { useState } from "react";
import { api, download, type User, type Workspace } from "../api";
import type { Dict } from "../i18n";
import { Icon } from "../icons";
import { errorText, type Notify } from "../lib";
import { Field, FileField } from "../ui/inputs";

export function WorkspaceForm({ t, onSaved, existing, notify }: {
  t: Dict; onSaved: () => Promise<void>; existing?: Workspace; notify?: Notify;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [logo, setLogo] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [error, setError] = useState("");

  const pick = (f: File) => {
    setLogo(f); setRemoveLogo(false); setError("");
    setPreview(URL.createObjectURL(f));
  };
  const clear = () => { setLogo(null); setPreview(null); if (existing?.hasLogo) setRemoveLogo(true); };

  const save = async () => {
    setError("");
    const form = new FormData();
    form.set("name", name);
    if (logo) form.set("logo", logo);
    if (removeLogo) form.set("removeLogo", "1");
    try {
      if (existing) await api.updateWorkspace(existing.id, form); else await api.createWorkspace(form);
      await onSaved();
      notify?.("ok", t.saved);
    } catch (e) { setError(errorText(t, e)); }
  };

  const shown = preview ?? (existing?.hasLogo && !removeLogo ? `/api/workspaces/${existing.id}/logo` : null);
  return (
    <section className="panel form-panel">
      <h2>{existing ? t.workspace : t.createWorkspace}</h2>
      {!existing && <p className="muted">{t.workspaceHelp}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <Field control label={t.workspaceName}>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t.logo} hint={t.logoHint}>
        <div className="logo-row">
          {shown ? <img className="logo-preview" alt={t.logo} src={shown} /> : <span className="logo-preview logo-empty" aria-hidden="true"><Icon name="database-zap" /></span>}
          <FileField label={shown ? t.replaceLogo : t.chooseLogo} accept="image/png,image/jpeg,image/gif,image/webp"
            file={logo} onFile={pick} onClear={clear} clearLabel={t.removeLogo} />
          {shown && !logo && <button type="button" className="btn btn-quiet" onClick={clear}>{t.removeLogo}</button>}
        </div>
      </Field>
      <button type="button" className="btn btn-primary" disabled={!name.trim()} onClick={save}>
        {existing ? t.save : t.createWorkspace}
      </button>
    </section>
  );
}

export function AccountView({ t, user, workspace, langControl, onSaved, onLogout, notify }: {
  t: Dict; user: User; workspace: Workspace; langControl: React.ReactNode; onSaved: () => Promise<void>; onLogout: () => void; notify: Notify;
}) {
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{t.navAccount}</h1><p className="muted">{user.name} · {user.email} · <span className="mono">{user.plan.toUpperCase()}</span></p></div>
        <span className="spacer" />
        <button type="button" className="btn btn-quiet" onClick={onLogout}><Icon name="log-out" />{t.logout}</button>
      </header>
      <div className="split">
        <WorkspaceForm t={t} existing={workspace} onSaved={onSaved} notify={notify} />
        <div className="stack">
          <section className="panel">
            <h2>{t.language}</h2>
            <div className="lang-slot">{langControl}</div>
          </section>
          <section className="panel">
            <h2>{t.backup}</h2>
            <p className="muted">{t.backupHelp}</p>
            <button type="button" className="btn btn-quiet"
              onClick={() => { download("/api/account/export", "dreviro-account-backup.json").then(() => notify("ok", t.backupDone)).catch(() => notify("err", t.errGeneric)); }}>
              <Icon name="download" />{t.backupAction}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
