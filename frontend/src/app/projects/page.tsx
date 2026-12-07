'use client';
// My projects: the signed-in client's projects from the API (GET /me/sessions), each with its studio
// and live state.
import {useEffect, useMemo, useState} from 'react';
import AppShell from '../../components/platform/AppShell';
import Icon from '../../components/platform/Icon';
import {EmptyState, PageHeader, StateBadge} from '../../components/platform/PageParts';
import {listMyProjects, type ProjectSummary} from '../../lib/api';
import {BRIEF_PAGE} from '../../lib/brief';
import {closeProject, currentProjectId, openProject, stateGroup, type StateGroup} from '../../lib/projects';
import {useShellLang} from '../../lib/usePlatformLang';
import {LoadingBlock} from '../../components/platform/Loading';

type Row = ProjectSummary;
const FILTERS: ('all' | StateGroup)[] = ['all', 'intake', 'design', 'review', 'approved', 'changes', 'closed'];

function Projects() {
  const {p, t, lang} = useShellLang();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | StateGroup>('all');

  const [failure, setFailure] = useState('');
  useEffect(() => {
    setCurrent(currentProjectId());
    listMyProjects().then(setRows).catch(e => { setRows([]); setFailure(e instanceof Error ? e.message : String(e)); });
  }, []);

  const shown = useMemo(() => (rows ?? []).filter(r => {
    const name = `${r.app_name} ${r.studio?.name ?? ''}`.toLowerCase();
    if (query.trim() && !name.includes(query.trim().toLowerCase())) return false;
    return filter === 'all' || stateGroup(r.state) === filter;
  }), [rows, query, filter]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {all: rows?.length ?? 0};
    for (const r of rows ?? []) c[stateGroup(r.state)] = (c[stateGroup(r.state)] ?? 0) + 1;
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

      {rows === null ? <LoadingBlock label={p.common.loading} lines={4} />
        : rows.length === 0 ? (
          <EmptyState icon="folder" title={p.projects.emptyTitle} body={p.projects.emptyBody}>
            <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace"><Icon name="chat" size={18} />{p.common.goChat}</a>
          </EmptyState>
        ) : shown.length === 0 ? <p className="mk-muted">{p.projects.noMatch}</p> : (
          <ul className="mk-project-grid">
            {shown.map(r => (
              <li key={r.id} className="mk-card mk-project" data-current={r.id === current}>
                <div className="mk-project-art"><Icon name={r.sector === 'real_estate' ? 'building' : 'folder'} size={40} /></div>
                <div className="mk-project-body">
                  <h2><bdi>{r.app_name || p.projects.unnamed}</bdi></h2>
                  <p className="mk-muted">
                    {r.studio && <><bdi>{r.studio.name}</bdi> · </>}{r.version ? `v${r.version}` : '—'} · {p.projects.created} <bdi>{date(r.created_at)}</bdi>
                  </p>
                </div>
                <div className="mk-project-foot">
                  <StateBadge state={r.state} />
                  {r.id === current && <span className="mk-badge mk-badge-current">{p.projects.current}</span>}
                  <span className="mk-project-actions">
                    <a className="mk-btn mk-btn-ghost mk-btn-xs" href={r.sector === 'real_estate' ? BRIEF_PAGE(r.id) : r.version ? '/app-preview' : '/workspace'} onClick={() => openProject(r.id)}>
                      {p.projects.open}
                    </a>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      {failure && <p className="mk-card mk-error" role="alert">{failure}</p>}
    </div>
  );
}

export default function ProjectsPage() {
  return <AppShell active="projects" requires="client"><Projects /></AppShell>;
}
