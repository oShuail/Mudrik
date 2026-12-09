'use client';
// App preview: the open project's prototype, full size, on a phone or tablet frame.
import {useState} from 'react';
import AppShell from '../../components/platform/AppShell';
import ProjectGuide from '../../components/platform/ProjectGuide';
import Icon from '../../components/platform/Icon';
import PhonePreview, {type Device} from '../../components/platform/PhonePreview';
import {EmptyState, PageHeader, ProjectGate, StateBadge, appName} from '../../components/platform/PageParts';
import {useCurrentProject} from '../../lib/projects';
import {useShellLang} from '../../lib/usePlatformLang';

function Preview() {
  const {p, t} = useShellLang();
  const {session, status, error} = useCurrentProject();
  const [device, setDevice] = useState<Device>('phone');
  const spec = session?.spec ?? null;
  const included = spec?.features.filter(f => f.status !== 'excluded') ?? [];

  return (
    <div className="mk-page">
      <PageHeader title={t.nav.preview} subtitle={p.preview.subtitle} actions={spec && (
        <>
          <div className="mk-segment" role="group" aria-label={p.common.phone + ' / ' + p.common.tablet}>
            <button type="button" aria-pressed={device === 'phone'} onClick={() => setDevice('phone')} title={p.common.phone}>
              <Icon name="phone" size={18} /><span>{p.common.phone}</span>
            </button>
            <button type="button" aria-pressed={device === 'tablet'} onClick={() => setDevice('tablet')} title={p.common.tablet}>
              <Icon name="tablet" size={18} /><span>{p.common.tablet}</span>
            </button>
          </div>
          <a className="mk-btn mk-btn-primary mk-btn-sm" href="/editor"><Icon name="pen" size={18} />{p.preview.openEditor}</a>
        </>
      )} />
      <ProjectGate status={status} error={error}>
        {session && <ProjectGuide sector="app_maker" state={session.state} href={session.state === 'declined' ? undefined : '/proposal'} />}
        {!spec ? (
          <EmptyState icon="phone" title={appName(spec) || p.projects.unnamed} body={p.common.noPrototype}>
            <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace"><Icon name="chat" size={18} />{p.common.goChat}</a>
          </EmptyState>
        ) : (
          <div className="mk-preview-layout">
            <div className="mk-stage"><PhonePreview spec={spec} device={device} title={appName(spec)} /></div>
            <aside className="mk-side-cards">
              <section className="mk-card">
                <p className="mk-label">{p.common.project}</p>
                <h2>{appName(spec)}</h2>
                <p className="mk-muted">{spec.meta.purpose}</p>
                <div className="mk-meta-row">
                  {session && <StateBadge state={session.state} />}
                  <span className="mk-badge">{p.common.version} <bdi>v{session?.version}</bdi></span>
                  {session?.mode === 'fixture' && <span className="mk-badge">{p.common.demo}</span>}
                </div>
                <a className="mk-link" href="/versions"><Icon name="history" size={16} />{p.preview.openVersions}</a>
              </section>
              <section className="mk-card">
                <p className="mk-label">{p.preview.screens} · {spec.screens.length}</p>
                <ul className="mk-chips">{spec.screens.map(s => <li key={s.id}><bdi>{s.title || s.id}</bdi></li>)}</ul>
              </section>
              <section className="mk-card">
                <p className="mk-label">{p.preview.features} · {included.length}</p>
                <ul className="mk-chips">
                  {included.map(f => <li key={f.id} data-review={f.status === 'needs_review'}><bdi>{f.title || f.catalog_id || f.id}</bdi></li>)}
                </ul>
              </section>
            </aside>
          </div>
        )}
      </ProjectGate>
    </div>
  );
}

export default function AppPreviewPage() {
  return <AppShell active="preview" requires="client" stage><Preview /></AppShell>;
}
