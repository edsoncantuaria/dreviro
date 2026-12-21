import type { ReactNode } from "react";
import type { Dict } from "./i18n";
import { BrandMark, Icon, type IconName } from "./icons";
import { Tip } from "./ui/overlay";
import type { Workspace } from "./api";

export type View = "migrations" | "new" | "records" | "exports" | "plans" | "account";

export const NAV: { view: View; icon: IconName; key: "navMigrations" | "navNew" | "navRecords" | "navExports" | "navPlans" | "navAccount" }[] = [
  { view: "migrations", icon: "arrow-right-left", key: "navMigrations" },
  { view: "new", icon: "upload", key: "navNew" },
  { view: "records", icon: "table-properties", key: "navRecords" },
  { view: "exports", icon: "download", key: "navExports" },
  { view: "plans", icon: "credit-card", key: "navPlans" },
  { view: "account", icon: "user-cog", key: "navAccount" },
];

export function Shell({ t, view, setView, collapsed, setCollapsed, workspace, children }: {
  t: Dict; view: View; setView: (v: View) => void; collapsed: boolean; setCollapsed: (v: boolean) => void;
  workspace?: Workspace; children: ReactNode;
}) {
  return (
    <div className={collapsed ? "app collapsed" : "app"}>
      <aside className="sidebar">
        <div className="side-brand"><BrandMark size={28} /><span className="side-label">Dreviro</span></div>
        {workspace && (
          <div className="ws-chip">
            {workspace.hasLogo
              ? <img src={`/api/workspaces/${workspace.id}/logo`} alt="" />
              : <span className="ws-initial" aria-hidden="true">{workspace.name.slice(0, 1).toUpperCase()}</span>}
            <span className="side-label">{workspace.name}</span>
          </div>
        )}
        <nav aria-label="Dreviro">
          {NAV.map((n) => {
            const btn = (
              <button type="button" className={view === n.view ? "nav-btn on" : "nav-btn"} aria-label={t[n.key]}
                aria-current={view === n.view ? "page" : undefined} onClick={() => setView(n.view)}>
                <Icon name={n.icon} size={18} /><span className="side-label">{t[n.key]}</span>
              </button>
            );
            return collapsed ? <Tip key={n.view} text={t[n.key]}>{btn}</Tip> : <span key={n.view} className="nav-slot">{btn}</span>;
          })}
        </nav>
        <button type="button" className="nav-btn collapse-btn" aria-expanded={!collapsed}
          aria-label={collapsed ? t.expandSidebar : t.collapseSidebar} onClick={() => setCollapsed(!collapsed)}>
          <Icon name={collapsed ? "panel-left-open" : "panel-left-close"} size={18} /><span className="side-label">{t.collapseSidebar}</span>
        </button>
      </aside>
      <main className="work">{children}</main>
      <nav className="bottom-bar" aria-label="Dreviro">
        {NAV.map((n) => (
          <button key={n.view} type="button" className={view === n.view ? "on" : ""} aria-current={view === n.view ? "page" : undefined}
            onClick={() => setView(n.view)}><Icon name={n.icon} size={20} /><span>{t[n.key]}</span></button>
        ))}
      </nav>
    </div>
  );
}
