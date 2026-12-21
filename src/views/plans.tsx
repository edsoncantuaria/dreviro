import { useEffect, useState } from "react";
import { api, download, type BillingSub } from "../api";
import type { Dict } from "../i18n";
import { Icon } from "../icons";
import { errorText, money, type Notify } from "../lib";
import { Combobox, Field, Segmented } from "../ui/inputs";
import { Menu } from "../ui/menu";
import { Confirm } from "../ui/overlay";
import { PLANS, checkoutAmountCents, type Plan } from "../../shared/core";

export function PlanCards({ t, currentPlan, onChoose, usage }: {
  t: Dict; currentPlan?: string; onChoose?: (plan: string) => void; usage?: number;
}) {
  const row = (label: string, value: string) => <li><span>{label}</span><b className="mono">{value}</b></li>;
  return (
    <div className="plan-row">
      {PLANS.map((p: Plan) => (
        <article key={p.id} className={currentPlan === p.id ? "plan current" : "plan"}>
          <header><h3>{p.id === "free" ? t.free : p.id.toUpperCase()}</h3>
            {currentPlan === p.id && <span className="tag tag-ok">{t.current}</span>}</header>
          <p className="price mono">{p.priceCents === 0 ? money(0) : money(p.priceCents)}<small>{t.perMonth}</small></p>
          <ul className="limits plain">
            {row(t.limitFile, `${p.maxFileMb} MB`)}
            {row(t.limitTables, String(p.maxTables))}
            {row(t.limitMigrations, currentPlan === p.id && usage !== undefined ? `${usage}/${p.maxMigrations}` : String(p.maxMigrations))}
            {row(t.limitRows, p.maxRowsPerTable.toLocaleString("pt-BR"))}
          </ul>
          {onChoose && p.priceCents > 0 && currentPlan !== p.id && (
            <button type="button" className="btn btn-quiet" onClick={() => onChoose(p.id)}>{t.choosePlan}</button>
          )}
        </article>
      ))}
    </div>
  );
}

const STATUS_TONE: Record<string, string> = { active: "ok", "partially-paid": "warn", pending: "mute", failed: "err", cancelled: "err" };

export function PlansView({ t, currentPlan, usage, notify }: { t: Dict; currentPlan: string; usage: number; notify: Notify }) {
  const [plan, setPlan] = useState("pro");
  const [provider, setProvider] = useState("mercadopago");
  const [installments, setInstallments] = useState("1");
  const [payPercent, setPayPercent] = useState("100");
  const [subs, setSubs] = useState<BillingSub[]>([]);
  const [providers, setProviders] = useState({ stripe: false, mercadopago: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState<BillingSub | null>(null);

  const load = () => api.billing().then((b) => { setSubs(b.subscriptions); setProviders(b.providers); }).catch(() => undefined);
  useEffect(() => { void load(); }, []);

  const chosen = PLANS.find((p) => p.id === plan) ?? PLANS[1]!;
  const now = checkoutAmountCents(chosen.priceCents, Number(payPercent));
  const configured = provider === "stripe" ? providers.stripe : providers.mercadopago;

  const go = async (fn: () => Promise<{ url: string }>) => {
    setBusy(true); setError("");
    try { window.location.href = (await fn()).url; } catch (e) { setError(errorText(t, e)); setBusy(false); }
  };

  return (
    <div className="page">
      <header className="page-head"><h1>{t.navPlans}</h1></header>
      <PlanCards t={t} currentPlan={currentPlan} onChoose={setPlan} usage={usage} />

      <section className="panel checkout">
        <h2>{t.checkoutTitle}</h2>
        {error && <div className="notice notice-err" role="alert"><Icon name="x-circle" /><span>{error}</span></div>}
        {!configured && <div className="notice notice-warn"><Icon name="alert-triangle" /><span>{t.providerMissing}</span></div>}
        <div className="checkout-grid">
          <Field label={t.plan}>
            <Combobox label={t.plan} value={plan} onChange={setPlan}
              options={PLANS.filter((p) => p.priceCents > 0).map((p) => ({ value: p.id, label: `${p.id.toUpperCase()} — ${money(p.priceCents)}${t.perMonth}` }))} />
          </Field>
          <Field label={t.provider}>
            <Segmented label={t.provider} value={provider} onChange={setProvider}
              options={[{ value: "mercadopago", label: "Mercado Pago" }, { value: "stripe", label: "Stripe" }]} />
          </Field>
          <Field label={t.installments}>
            <Combobox label={t.installments} value={installments} onChange={setInstallments}
              options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}x` }))} />
          </Field>
          <Field label={t.payNow}>
            <Segmented label={t.payNow} value={payPercent} onChange={setPayPercent}
              options={[{ value: "100", label: t.payFull }, { value: "50", label: t.payHalf }]} />
          </Field>
        </div>
        <p className="summary-line">
          <span>{t.chargedNow}: <b className="mono">{money(now)}</b></span>
          <span>{t.chargedLater}: <b className="mono">{money(chosen.priceCents - now)}</b></span>
        </p>
        <button type="button" className="btn btn-primary" disabled={busy}
          onClick={() => go(() => api.checkout(plan, provider, Number(installments), Number(payPercent)))}>
          <Icon name="credit-card" />{t.checkout}
        </button>
      </section>

      {subs.length > 0 && (
        <section>
          <h2>{t.history}</h2>
          <div className="grid-wrap">
            <table className="grid">
              <thead><tr><th>{t.plan}</th><th>{t.provider}</th><th className="num">{t.installments}</th>
                <th className="num">{t.paid}</th><th className="num">{t.remaining}</th><th>{t.status}</th><th /></tr></thead>
              <tbody>
                {subs.map((s) => (
                  <tr key={s.id}>
                    <td>{s.plan.toUpperCase()}</td><td>{s.provider}</td><td className="num mono">{s.installments}x</td>
                    <td className="num mono">{money(s.paidCents)}</td><td className="num mono">{money(s.remainingCents)}</td>
                    <td><span className={`tag tag-${STATUS_TONE[s.status] ?? "mute"}`}>{(t.subStatus as Record<string, string>)[s.status] ?? s.status}</span></td>
                    <td className="cell-actions">
                      <Menu label={`${t.actions} #${s.id}`} items={[
                        { label: t.downloadReceipt, disabled: !s.hasReceipt, onClick: () => { download(`/api/billing/subscriptions/${s.id}/receipt`, `dreviro-receipt-${s.id}.txt`).catch(() => notify("err", t.errGeneric)); } },
                        { label: t.payRemaining, disabled: s.status !== "partially-paid", onClick: () => { void go(() => api.payRemaining(s.id)); } },
                        { label: t.cancelSubscription, danger: true, disabled: s.status === "cancelled" || s.status === "failed", onClick: () => setCancel(s) },
                      ]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {cancel && (
        <Confirm heading={t.cancelSubTitle} body={t.cancelSubBody.replace("{paid}", money(cancel.paidCents))} confirmLabel={t.cancelSubscription}
          cancelLabel={t.keep} closeLabel={t.close} danger onCancel={() => setCancel(null)}
          onConfirm={async () => {
            try { await api.cancelSubscription(cancel.id); notify("ok", t.subCancelled); await load(); } catch (e) { notify("err", errorText(t, e)); }
            setCancel(null);
          }} />
      )}
    </div>
  );
}
