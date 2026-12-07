'use client';
// Landing page (platform identity). The phone in the hero is the real prototype renderer (/preview)
// showing the hand-written coffee fixture; the laptop beside it is a decorative illustration.
import Icon from '../components/platform/Icon';
import Logo from '../components/platform/Logo';
import {usePlatformLang} from '../lib/usePlatformLang';

export default function Landing() {
  const {lang, dir, t, toggle} = usePlatformLang();
  return (
    <div className="mk mk-landing" dir={dir} lang={lang}>
      <a className="mk-skip" href="#mk-main">{t.skip}</a>
      <header className="mk-landing-nav">
        <a href="/" aria-label={t.brand}><Logo size={38} /></a>
        <nav aria-label={t.menu}>
          <a href="#features">{t.navFeatures}</a>
          <a href="#how">{t.navHow}</a>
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
            <h1>{t.heroTitle}</h1>
            <p>{t.heroBody}</p>
            <div className="mk-hero-cta">
              <a className="mk-btn mk-btn-primary" href="/workspace"><Icon name="plus" size={18} />{t.newProject}</a>
              <a className="mk-btn mk-btn-ghost" href="#how"><Icon name="play" size={18} />{t.howItWorks}</a>
            </div>
          </div>
          <div className="mk-hero-art">
            <div className="mk-laptop" aria-hidden="true">
              <div className="mk-laptop-screen">
                <span className="mk-sk mk-sk-bar" />
                <span className="mk-sk mk-sk-side" />
                <span className="mk-sk mk-sk-main" />
                <span className="mk-sk mk-sk-card" />
                <span className="mk-sk mk-sk-card mk-sk-card2" />
              </div>
              <div className="mk-laptop-base" />
            </div>
            <figure className="mk-hero-phone">
              <div className="mk-phone-frame">
                <iframe src="/preview" title={t.heroPhone} loading="lazy" tabIndex={-1} />
              </div>
              <figcaption>{t.heroPhone}</figcaption>
            </figure>
          </div>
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
