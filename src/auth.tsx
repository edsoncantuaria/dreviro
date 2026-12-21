import { useState } from "react";
import { api, type User } from "./api";
import type { Dict } from "./i18n";
import { BrandMark, Icon } from "./icons";
import { errorText, type Notify } from "./lib";
import { Field } from "./ui/inputs";

export type AuthMode = "login" | "register" | "forgot" | "reset";

const SAMPLE: [string, string, string][] = [
  ["Memo", "longtext", "TEXT"], ["Currency", "money", "DECIMAL(19,4)"], ["Yes/No", "boolean", "BOOLEAN"], ["Date/Time", "date", "DATE"],
];

export function AuthScreen({ t, mode, setMode, resetToken, onDone, onHome, notify, langControl }: {
  t: Dict; mode: AuthMode; setMode: (m: AuthMode) => void; resetToken: string | null;
  onDone: (u: User) => void; onHome: () => void; notify: Notify; langControl: React.ReactNode;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true); setError("");
    try {
      if (mode === "register") onDone((await api.register(name, email, password)).user);
      else if (mode === "login") onDone((await api.login(email, password)).user);
      else if (mode === "forgot") { await api.forgot(email); notify("ok", t.resetSent); setMode("login"); }
      else if (resetToken) {
        await api.reset(resetToken, password);
        notify("ok", t.resetDone);
        window.history.replaceState(null, "", "/");
        setMode("login");
      }
    } catch (e) { setError(errorText(t, e)); } finally { setBusy(false); }
  };

  const title = mode === "register" ? t.createAccount : mode === "forgot" ? t.recover : mode === "reset" ? t.newPassword : t.login;
  const cta = mode === "forgot" ? t.sendReset : mode === "reset" ? t.saveNewPassword : title;

  return (
    <div className="auth">
      <aside className="auth-side">
        <button type="button" className="brand brand-light" onClick={onHome}><BrandMark size={30} />Dreviro</button>
        <div className="auth-proof" aria-hidden="true">
          <p className="mono muted-light">.accdb → web → SQL</p>
          {SAMPLE.map(([a, w, s], i) => (
            <div className="auth-row" key={a} style={{ "--i": i } as React.CSSProperties}>
              <span className="mono">{a}</span><Icon name="arrow-right-left" size={13} /><span className="mono">{w}</span><span className="mono muted-light">{s}</span>
            </div>
          ))}
        </div>
        <p className="auth-claim">{t.authClaim}</p>
      </aside>
      <main className="auth-main">
        <div className="auth-top"><span className="spacer" />{langControl}</div>
        <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
          <h1>{title}</h1>
          {error && <div className="notice notice-err" role="alert"><Icon name="x-circle" /><span>{error}</span></div>}
          {mode === "register" && (
            <Field control label={t.name}><input className="input" value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} /></Field>
          )}
          {mode !== "reset" && (
            <Field control label={t.email}><input className="input" type="email" value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} /></Field>
          )}
          {mode !== "forgot" && (
            <Field label={mode === "reset" ? t.newPassword : t.password} hint={mode === "login" ? undefined : t.passwordHint}>
              <div className="pw">
                <input className="input" type={show ? "text" : "password"} value={password} aria-label={mode === "reset" ? t.newPassword : t.password}
                  autoComplete={mode === "login" ? "current-password" : "new-password"} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="icon-btn" aria-label={show ? t.hidePassword : t.showPassword} aria-pressed={show}
                  onClick={() => setShow((v) => !v)}><Icon name={show ? "eye-off" : "eye"} /></button>
              </div>
            </Field>
          )}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{cta}</button>
          <div className="auth-links">
            {mode === "login" && <button type="button" className="link-btn" onClick={() => setMode("register")}>{t.createAccount}</button>}
            {mode === "login" && <button type="button" className="link-btn" onClick={() => setMode("forgot")}>{t.recover}</button>}
            {mode !== "login" && <button type="button" className="link-btn" onClick={() => setMode("login")}>{t.backToLogin}</button>}
          </div>
        </form>
      </main>
    </div>
  );
}
