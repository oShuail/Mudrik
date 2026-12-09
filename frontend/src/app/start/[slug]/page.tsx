'use client';
// A studio's client link: /start/<studio>. The client signs in (or signs up), then starts a project
// with that studio. The project is priced with that studio's catalog and sent to that studio only.
import {useEffect, useState} from 'react';
import {useParams} from 'next/navigation';
import AppShell from '../../../components/platform/AppShell';
import Icon from '../../../components/platform/Icon';
import {EmptyState} from '../../../components/platform/PageParts';
import {ApiError, createIntakeSession, getStudio, type Studio} from '../../../lib/api';
import {BRIEF_PAGE, startBrief} from '../../../lib/brief';
import {isMudrik, isStudio, loginUrl, useUser} from '../../../lib/auth';
import {PICKED_STUDIO, openProject} from '../../../lib/projects';
import {useShellLang} from '../../../lib/usePlatformLang';
import {LoadingBlock} from '../../../components/platform/Loading';
import {GUIDE_TEXT} from '../../../lib/guideText';
import {COMPANY_TEXT} from '../../../lib/companyText';
import VillaCard from '../../../components/company/VillaCard';
import {getPublicWorks, type PublicWork, type VillaWork} from '../../../lib/studio';

function Start() {
  const {a, lang} = useShellLang();
  const g = GUIDE_TEXT[lang];
  const slug = String(useParams().slug ?? '');
  const {user, ready} = useUser();
  const [studio, setStudio] = useState<Studio | null | 'missing'>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [works, setWorks] = useState<PublicWork[]>([]);
  useEffect(() => { getPublicWorks(slug).then(setWorks).catch(() => setWorks([])); }, [slug]);

  useEffect(() => {
    getStudio(slug).then(s => { setStudio(s); window.localStorage.setItem(PICKED_STUDIO, s.slug); })
      .catch(e => setStudio(e instanceof ApiError && e.status === 404 ? 'missing' : null));
  }, [slug]);

  const start = async () => {
    setBusy(true); setError('');
    try {
      if (studio && studio !== 'missing' && studio.sector === 'real_estate') {
        const brief = await startBrief(slug);   // a design office: the client starts a villa brief
        window.location.assign(BRIEF_PAGE(brief.id));
        return;
      }
      const s = await createIntakeSession(slug);
      openProject(s.id);
      window.location.assign('/workspace');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };

  if (studio === 'missing') return <EmptyState icon="building" title={a.unknownStudio} body={a.unknownStudioBody} />;
  if (!studio || !ready) return <div className="mk-page mk-page-narrow"><LoadingBlock /></div>;
  const here = `/start/${slug}`;
  const kind = studio.sector === 'real_estate' ? 'real_estate' : 'app_maker';
  return (
    <div className="mk-page mk-page-narrow mk-start-page">
      <section className="mk-card mk-start-hero">
        <span className="mk-studio-mark mk-studio-mark-lg" aria-hidden="true">{studio.name.trim().slice(0, 1)}</span>
        <p className="mk-label">{g.start.kinds[kind].name}</p>
        <h1><bdi>{studio.name}</bdi></h1>
        {studio.summary && (
          <details className="mk-start-about">
            <summary><bdi>{studio.summary}</bdi></summary>
          </details>
        )}
        <ol className="mk-how">{g.start.how.map((h, i) => <li key={h}><span>{i + 1}</span>{h}</li>)}</ol>
        {!user ? (
          <div className="mk-empty-actions">
            <a className="mk-btn mk-btn-primary" href={`/signup?next=${encodeURIComponent(here)}`}>{a.signUp}<Icon name="arrow" size={18} /></a>
            <a className="mk-btn mk-btn-ghost" href={loginUrl(here)}>{a.signIn}</a>
          </div>
        ) : isStudio(user) || isMudrik(user) ? <p className="mk-muted">{a.clientOnlyBody}</p> : (
          <div className="mk-empty-actions">
            <button type="button" className="mk-btn mk-btn-primary" data-action="start-project" disabled={busy} onClick={start}>
              {g.start.go(kind)}<Icon name="arrow" size={18} /></button>
          </div>
        )}
        {kind !== 'real_estate' && <p className="mk-note"><Icon name="chat" size={14} />{a.chatOnHold}</p>}
        {error && <p className="mk-login-warn" role="alert">{error}</p>}
      </section>
      {works.length > 0 && (
        <section className="mk-start-works" data-section="studio-works">
          <h2 className="mk-section-title">{COMPANY_TEXT[lang].pages.works.title}</h2>
          <div className="mk-works-grid">
            {works.slice(0, 6).map(w => ('style' in w
              ? <VillaCard key={w.id} work={w as VillaWork} slug={studio.slug} />
              : (
                <article key={w.id} className="mk-card mk-work mk-app-work">
                  <div className="mk-app-work-head">
                    <span className="mk-feature-icon"><Icon name="phone" size={20} /></span>
                    <div><h3><bdi>{w.title}</bdi></h3>
                      <p className="mk-muted"><bdi dir="ltr">{w.platforms.join(' · ')}</bdi></p></div>
                  </div>
                  <ul className="mk-work-facts">
                    <li>{COMPANY_TEXT[lang].works.featuresN(w.features)}</li>
                    {w.duration_weeks && <li>{COMPANY_TEXT[lang].works.weeksN(w.duration_weeks)}</li>}
                  </ul>
                </article>
              )))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function StartPage() {
  return <AppShell active="projects"><Start /></AppShell>;
}
