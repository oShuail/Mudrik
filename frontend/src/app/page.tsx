'use client';
// Landing page for companies (app studios and design offices). The hero art is decorative.
import Icon from '../components/platform/Icon';
import Logo from '../components/platform/Logo';
import {usePlatformLang} from '../lib/usePlatformLang';
import type {PlatformText} from '../lib/platformText';

type Mock = PlatformText['mock'];

// Decorative mockups for the hero: a company dashboard on the laptop and a demo coffee app on the phone.
// Illustrative demo numbers only, not live data.
function DashMock({m}: {m: Mock}) {
  return (
    <div className="mk-dm">
      <div className="mk-dm-side"><i className="mk-dm-logo" /><i /><i className="on" /><i /><i /></div>
      <div className="mk-dm-main">
        <b className="mk-dm-title">{m.dash}</b>
        <div className="mk-dm-stats">{m.stats.map(([k, v]) => <span key={k}><b>{v}</b>{k}</span>)}</div>
        <div className="mk-dm-rows">
          {m.rows.map(r => (
            <span key={r.name} className="mk-dm-row">
              <i className={`mk-dm-kind mk-dm-${r.kind}`} />
              <span className="mk-dm-name"><b>{r.name}</b><small>{r.meta}</small></span>
              <em data-tone={r.tone}>{r.badge}</em>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function PhoneMock({m}: {m: Mock}) {
  return (
    <div className="mk-pm">
      <i className="mk-pm-island" />
      <div className="mk-pm-head"><small>{m.hello}</small><b>{m.app}</b></div>
      <span className="mk-pm-search">{m.search}</span>
      <div className="mk-pm-cats">{m.cats.map((c, i) => <span key={c} className={i === 0 ? 'on' : ''}>{c}</span>)}</div>
      <div className="mk-pm-grid">
        {m.items.map(([n, p], i) => (
          <span key={n} className="mk-pm-item">
            <i className={`mk-pm-cup c${i}`} />
            <b>{n}</b><small>{p} {m.cur}</small>
          </span>
        ))}
      </div>
      <span className="mk-pm-cart"><b>{m.cart}</b><small>{m.cartMeta}</small></span>
    </div>
  );
}

export default function Landing() {
  const {lang, dir, t, toggle} = usePlatformLang();
  return (
    <div className="mk mk-landing" dir={dir} lang={lang}>
      <a className="mk-skip" href="#mk-main">{t.skip}</a>
      <header className="mk-landing-nav">
        <a href="/" aria-label={t.brand}><Logo size={38} /></a>
        <nav aria-label={t.menu}>
          <a href="#how">{t.navHow}</a>
          <a href="#features">{t.navFeatures}</a>
          <a href="#sectors">{t.navSectors}</a>
        </nav>
        <div className="mk-landing-actions">
          <button type="button" className="mk-chip" onClick={toggle} lang={lang === 'ar' ? 'en' : 'ar'}>
            <Icon name="globe" size={16} />{t.toLang}
          </button>
          <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace">{t.startNow}</a>
        </div>
      </header>

      <main id="mk-main">
        <section className="mk-hero">
          <div className="mk-hero-copy">
            <span className="mk-hero-for">{t.heroFor}</span>
            <h1>{t.heroTitle}</h1>
            <p>{t.heroBody}</p>
            <div className="mk-hero-cta">
              <a className="mk-btn mk-btn-primary" href="/register-company"><Icon name="building" size={18} />{t.newProject}</a>
              <a className="mk-btn mk-btn-ghost" href="/login">{t.heroSignIn}</a>
            </div>
          </div>
          <div className="mk-hero-art" aria-hidden="true">
            <div className="mk-laptop">
              <div className="mk-laptop-screen"><DashMock m={t.mock} /></div>
              <div className="mk-laptop-base" />
            </div>
            <div className="mk-hero-phone">
              <div className="mk-phone-frame"><PhoneMock m={t.mock} /></div>
            </div>
          </div>
        </section>

        <section id="how" className="mk-section">
          <header className="mk-section-head">
            <h2>{t.howTitle}</h2>
            <p>{t.howBody}</p>
          </header>
          <ol className="mk-journey">
            {t.steps.map((s, i) => (
              <li key={s.title}>
                <span className="mk-journey-dot">{i + 1}</span>
                <strong>{s.title}</strong>
                <small>{s.body}</small>
              </li>
            ))}
          </ol>
        </section>

        <section id="features" className="mk-features" aria-label={t.navFeatures}>
          {t.features.map(f => (
            <article key={f.title} className="mk-card mk-feature">
              <span className="mk-feature-icon"><Icon name={f.icon} size={22} /></span>
              <h2>{f.title}</h2>
              <p>{f.body}</p>
            </article>
          ))}
        </section>

        <section id="sectors" className="mk-section">
          <header className="mk-section-head">
            <h2>{t.sectorsTitle}</h2>
            <p>{t.sectorsBody}</p>
          </header>
          <div className="mk-sectors">
            {t.sectors.map(s => (
              <article key={s.title} className="mk-card mk-sector">
                <span className="mk-feature-icon"><Icon name={s.icon} size={22} /></span>
                <div><h3>{s.title}</h3><p>{s.body}</p></div>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="mk-footer">
        <Logo size={26} />
        <p>{t.footer}</p>
      </footer>
    </div>
  );
}
