'use client';
// A studio's client link: /start/<studio>. The client signs in (or signs up), then starts a project
// with that studio. The project is priced with that studio's catalog and sent to that studio only.
import {useEffect, useState} from 'react';
import {useParams} from 'next/navigation';
import AppShell from '../../../components/platform/AppShell';
import Icon from '../../../components/platform/Icon';
import {EmptyState, PageHeader} from '../../../components/platform/PageParts';
import {ApiError, createIntakeSession, getStudio, type Studio} from '../../../lib/api';
import {BRIEF_PAGE, startBrief} from '../../../lib/brief';
import {isMudrik, isStudio, loginUrl, useUser} from '../../../lib/auth';
import {PICKED_STUDIO, openProject} from '../../../lib/projects';
import {useShellLang} from '../../../lib/usePlatformLang';
import {LoadingBlock} from '../../../components/platform/Loading';

function Start() {
  const {a} = useShellLang();
  const slug = String(useParams().slug ?? '');
  const {user, ready} = useUser();
  const [studio, setStudio] = useState<Studio | null | 'missing'>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
  return (
    <div className="mk-page mk-page-narrow">
      <PageHeader title={a.startTitle(studio.name)} subtitle={a.startBody} />
      <section className="mk-card mk-empty">
        <span className="mk-feature-icon"><Icon name="building" size={24} /></span>
        <h2><bdi>{studio.name}</bdi></h2>
        {studio.summary && <p className="mk-muted"><bdi>{studio.summary}</bdi></p>}
        {!user ? (
          <div className="mk-empty-actions">
            <a className="mk-btn mk-btn-primary mk-btn-sm" href={`/signup?next=${encodeURIComponent(here)}`}>{a.signUp}</a>
            <a className="mk-btn mk-btn-ghost mk-btn-sm" href={loginUrl(here)}>{a.signIn}</a>
          </div>
        ) : isStudio(user) || isMudrik(user) ? <p className="mk-muted">{a.clientOnlyBody}</p> : (
          <div className="mk-empty-actions">
            <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="start-project" disabled={busy} onClick={start}>
              <Icon name="plus" size={18} />{a.startButton}</button>
          </div>
        )}
        {studio.sector !== 'real_estate' && <p className="mk-note"><Icon name="chat" size={14} />{a.chatOnHold}</p>}
        {error && <p className="mk-login-warn" role="alert">{error}</p>}
      </section>
    </div>
  );
}

export default function StartPage() {
  return <AppShell active="projects"><Start /></AppShell>;
}
