'use client';
// My projects: the sessions created in this browser, each with its live state from the API.
import {useEffect, useMemo, useState} from 'react';
import AppShell from '../../components/platform/AppShell';
import Icon from '../../components/platform/Icon';
import {EmptyState, PageHeader, StateBadge, appName} from '../../components/platform/PageParts';
import {ApiError, getSession, type SessionView} from '../../lib/api';
import {closeProject, currentProjectId, forgetProject, listProjects, openProject, stateGroup, type ProjectRef, type StateGroup} from '../../lib/projects';
import {useShellLang} from '../../lib/usePlatformLang';

type Row = ProjectRef & {view: SessionView | null; gone: boolean};
const CATEGORY_ICON: Record<string, string> = {ordering: 'cup', booking: 'calendar', listings: 'building'};
const FILTERS: ('all' | StateGroup)[] = ['all', 'intake', 'design', 'review', 'approved', 'changes', 'closed'];

function Projects() {
  const {p, t, lang} = useShellLang();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | StateGroup>('all');

  const load = async () => {
    setCurrent(currentProjectId());
    const refs = listProjects();
    setRows(await Promise.all(refs.map(async ref => {
      try { return {...ref, view: await getSession(ref.id), gone: false}; }
      catch (e) { return {...ref, view: null, gone: e instanceof ApiError && e.status === 404}; }
    })));
  };
  useEffect(() => { void load(); }, []);

  const shown = useMemo(() => (rows ?? []).filter(r => {
    const name = appName(r.view?.spec).toLowerCase();
    if (query.trim() && !name.includes(query.trim().toLowerCase())) return false;
    return filter === 'all' || (r.view && stateGroup(r.view.state) === filter);
  }), [rows, query, filter]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {all: rows?.length ?? 0};
    for (const r of rows ?? []) if (r.view) c[stateGroup(r.view.state)] = (c[stateGroup(r.view.state)] ?? 0) + 1;
    return c;
  }, [rows]);

  const date = (iso: string) => new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});

  return (
    <div className="mk-page">
      <PageHeader title={t.nav.projects} subtitle={p.projects.subtitle} />
      <section className="mk-toolbar">
        <label className="mk-search">
          <Icon name="search" size={18} />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={p.projects.search} aria-label={p.projects.search} />
        </label>
        <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace" onClick={() => closeProject()}>
          <Icon name="plus" size={18} />{p.projects.newProject}
        </a>
      </section>
      <div className="mk-tabs" role="tablist" aria-label={p.common.state}>
        {FILTERS.filter(f => f === 'all' || counts[f]).map(f => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>
            {f === 'all' ? p.projects.all : p.groups[f]} <span>{counts[f] ?? 0}</span>
          </button>
        ))}
      </div>

      {rows === null ? <p className="mk-muted" role="status">{p.common.loading}</p>
        : rows.length === 0 ? (
          <EmptyState icon="folder" title={p.projects.emptyTitle} body={p.projects.emptyBody}>
            <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace"><Icon name="chat" size={18} />{p.common.goChat}</a>
          </EmptyState>
        ) : shown.length === 0 ? <p className="mk-muted">{p.projects.noMatch}</p> : (
          <ul className="mk-project-grid">
            {shown.map(r => {
              const spec = r.view?.spec;
              const name = appName(spec) || p.projects.unnamed;
              return (
                <li key={r.id} className="mk-card mk-project" data-current={r.id === current}>
                  <div className="mk-project-art"><Icon name={CATEGORY_ICON[spec?.meta.category ?? ''] ?? 'folder'} size={40} /></div>
                  <div className="mk-project-body">
                    <h2>{r.view ? name : p.projects.unavailable}</h2>
                    <p className="mk-muted">
                      {r.view ? <>{r.view.mode === 'fixture' ? `${p.common.demo} · ` : ''}{r.view.version ? `v${r.view.version}` : '—'} · </> : null}
                      {p.projects.created} <bdi>{date(r.created_at)}</bdi>
                    </p>
                    {!r.view && <p className="mk-muted">{r.gone ? p.common.missingBody : p.common.errorTitle}</p>}
                  </div>
                  <div className="mk-project-foot">
                    {r.view ? <StateBadge state={r.view.state} /> : <span className="mk-badge mk-badge-closed">{p.projects.unavailable}</span>}
                    {r.id === current && <span className="mk-badge mk-badge-current">{p.projects.current}</span>}
                    <span className="mk-project-actions">
                    {r.view && (
                      <a className="mk-btn mk-btn-ghost mk-btn-xs" href={r.view.spec ? '/app-preview' : '/workspace'} onClick={() => openProject(r.id)}>
                        {p.projects.open}
                      </a>
                    )}
                    <button type="button" className="mk-icon-btn mk-icon-btn-sm" title={p.projects.remove} aria-label={p.projects.remove}
                      onClick={() => { forgetProject(r.id); void load(); }}><Icon name="close" size={16} /></button>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      <p className="mk-note"><Icon name="globe" size={16} />{p.projects.note}</p>
    </div>
  );
}

export default function ProjectsPage() {
  return <AppShell active="projects"><Projects /></AppShell>;
}
