import { useEffect, useRef, type ReactNode } from "react";
import { BenchDemo } from "./demo";
import type { Dict } from "./i18n";
import { BrandMark, Icon } from "./icons";
import { Disclosure } from "./ui/menu";
import { PlanCards } from "./views/plans";
import { mapAccessType } from "../shared/core";

const TYPES = ["Text", "Memo", "Long", "BigInt", "Double", "Currency", "DateTime", "Boolean", "GUID", "Attachment", "OLE"];

function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.classList.add("in");
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.disconnect(); }
    }, { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <section ref={ref} className={`reveal ${className}`}>{children}</section>;
}

export function Landing({ t, langControl, onLogin, onStart }: { t: Dict; langControl: ReactNode; onLogin: () => void; onStart: () => void }) {
  return (
    <div className="landing">
      <header className="land-top">
        <span className="brand"><BrandMark size={30} />Dreviro</span>
        <span className="spacer" />
        {langControl}
        <button type="button" className="btn btn-quiet" onClick={onLogin}>{t.login}</button>
      </header>

      <section className="land-hero">
        <div className="hero-copy">
          <h1>{t.heroTitle}</h1>
          <p>{t.heroSub}</p>
          <button type="button" className="btn btn-primary btn-lg" onClick={onStart}><Icon name="upload" />{t.startCta}</button>
        </div>
        <ul className="hero-facts mono plain" aria-label={t.heroFactsLabel}>
          {t.heroFacts.map((f) => <li key={f}>{f}</li>)}
        </ul>
      </section>

      <section className="land-demo"><BenchDemo t={t} onStart={onStart} /></section>

      <Reveal className="land-types">
        <h2>{t.typesTitle}</h2>
        <p className="muted">{t.typesHelp}</p>
        <div className="type-grid">
          {TYPES.map((a, i) => {
            const m = mapAccessType(a);
            return (
              <div key={a} className="type-row" style={{ "--i": i } as React.CSSProperties}>
                <span className="mono">{a}</span><Icon name="arrow-right-left" size={14} />
                <span className="mono web">{m.web}</span>
                {m.warning ? <span className="tag tag-warn">{(t.warns as Record<string, string>)[m.warning]}</span> : <span />}
              </div>
            );
          })}
        </div>
      </Reveal>

      <Reveal className="land-flow">
        <h2>{t.flowTitle}</h2>
        <dl>
          {t.flow.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </Reveal>

      <Reveal className="land-plans">
        <h2>{t.plansTitle}</h2>
        <p className="muted">{t.plansHelp}</p>
        <PlanCards t={t} />
      </Reveal>

      <Reveal className="land-faq">
        <h2>{t.faqTitle}</h2>
        {t.faq.map(([q, a]) => <Disclosure key={q} title={q}><p>{a}</p></Disclosure>)}
      </Reveal>

      <footer className="land-foot">
        <div><strong>{t.finalTitle}</strong><p className="muted">{t.finalHelp}</p></div>
        <button type="button" className="btn btn-primary btn-lg" onClick={onStart}><Icon name="upload" />{t.startCta}</button>
      </footer>
    </div>
  );
}
