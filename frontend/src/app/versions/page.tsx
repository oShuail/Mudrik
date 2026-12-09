'use client';
// Version history: every version of the open project (append-only), preview any of them, restore one
// as a new version, or undo the last edit. All through the existing versions/undo/restore API.
import {useCallback, useEffect, useState} from 'react';
import AppShell from '../../components/platform/AppShell';
import ProjectGuide from '../../components/platform/ProjectGuide';
import Icon from '../../components/platform/Icon';
import PhonePreview from '../../components/platform/PhonePreview';
import {EmptyState, PageHeader, ProjectGate, appName} from '../../components/platform/PageParts';
import {getSpec, listVersions, restoreVersion, undo, type VersionInfo} from '../../lib/api';
import type {AppSpec} from '../../lib/contracts';
import {useCurrentProject} from '../../lib/projects';
import {useShellLang} from '../../lib/usePlatformLang';

function Versions() {
  const {p, t, lang} = useShellLang();
  const {session, status, error, reload} = useCurrentProject();
  const [versions, setVersions] = useState<VersionInfo[]>([]);
  const [shown, setShown] = useState<number | null>(null);
  const [shownSpec, setShownSpec] = useState<AppSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const latest = versions.at(-1)?.version ?? null;

  const loadVersions = useCallback(async () => {
    if (!session) return;
    const list = await listVersions(session.id);
    setVersions(list.versions);
    setShown(list.latest);
  }, [session]);
  useEffect(() => { void loadVersions().catch(e => setNote(e instanceof Error ? e.message : String(e))); }, [loadVersions]);
  useEffect(() => {
    if (!session || shown === null) return;
    getSpec(session.id, shown).then(setShownSpec).catch(e => setNote(e instanceof Error ? e.message : String(e)));
  }, [session, shown]);

  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try { await fn(); setNote(message); await reload(); }
    catch (e) { setNote(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const when = (iso: string) => new Date(iso).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});

  return (
    <div className="mk-page">
      <PageHeader title={t.nav.versions} subtitle={p.versions.subtitle} actions={session && latest !== null && latest > 1 && (
        <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" disabled={busy}
          onClick={() => run(() => undo(session.id, latest), p.versions.undo)}>
          <Icon name="undo" size={18} />{p.versions.undo}
        </button>
      )} />
      <ProjectGate status={status} error={error}>
        {session && <ProjectGuide sector="app_maker" state={session.state} href={session.state === 'declined' ? undefined : '/proposal'} />}
        {!session?.spec ? (
          <EmptyState icon="history" title={appName(session?.spec) || p.projects.unnamed} body={p.common.noPrototype}>
            <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace"><Icon name="chat" size={18} />{p.common.goChat}</a>
          </EmptyState>
        ) : (
          <div className="mk-versions-layout">
            <ol className="mk-card mk-timeline" reversed>
              {[...versions].reverse().map(v => {
                const isLatest = v.version === latest;
                return (
                  <li key={v.version} aria-current={v.version === shown}>
                    <button type="button" className="mk-version" onClick={() => setShown(v.version)}>
                      <span className="mk-version-dot" data-latest={isLatest}>{isLatest ? <Icon name="check" size={14} /> : null}</span>
                      <span className="mk-version-body">
                        <span className="mk-version-head">
                          <strong><bdi>v{v.version}</bdi></strong>
                          {isLatest && <span className="mk-badge mk-badge-approved">{p.versions.current}</span>}
                          <span className={`mk-badge mk-type-${v.change_type}`}>{p.versions.types[v.change_type] ?? v.change_type}</span>
                        </span>
                        <span className="mk-version-summary"><bdi>{v.change_summary}</bdi></span>
                        <small className="mk-muted">
                          <bdi>{when(v.created_at)}</bdi> · {p.versions.by} <bdi>{v.created_by}</bdi>
                          {v.restored_from !== null && <> · {p.versions.restoredFrom} <bdi>v{v.restored_from}</bdi></>}
                        </small>
                      </span>
                    </button>
                    {!isLatest && latest !== null && (
                      <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" disabled={busy}
                        onClick={() => run(() => restoreVersion(session.id, v.version, latest), `${p.versions.restore} v${v.version}`)}>
                        {p.versions.restore}
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="mk-stage">
              <p className="mk-label">{p.versions.previewing} <bdi>v{shown}</bdi>{shown !== latest && ` · ${p.common.readOnly}`}</p>
              <PhonePreview spec={shownSpec} title={`${appName(session.spec)} v${shown}`} />
              <p className="mk-muted" role="status">{note}</p>
            </div>
          </div>
        )}
      </ProjectGate>
    </div>
  );
}

export default function VersionsPage() {
  return <AppShell active="versions" requires="client" stage><Versions /></AppShell>;
}
