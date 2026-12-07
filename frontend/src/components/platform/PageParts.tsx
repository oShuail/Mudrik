'use client';
// Building blocks shared by the platform's inner pages.
import type {ReactNode} from 'react';
import Icon from './Icon';
import {useShellLang} from '../../lib/usePlatformLang';
import {stateGroup, type ProjectStatus} from '../../lib/projects';
import {LoadingBlock} from './Loading';

export function PageHeader({title, subtitle, actions}: {title: string; subtitle?: string; actions?: ReactNode}) {
  return (
    <header className="mk-page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="mk-page-actions">{actions}</div>}
    </header>
  );
}

export function StateBadge({state}: {state: string}) {
  const {p} = useShellLang();
  const group = stateGroup(state);
  return <span className={`mk-badge mk-badge-${group}`}>{p.groups[group]}</span>;
}

export function EmptyState({icon = 'folder', title, body, children}: {icon?: string; title: string; body?: string; children?: ReactNode}) {
  return (
    <div className="mk-card mk-empty">
      <span className="mk-feature-icon"><Icon name={icon} size={24} /></span>
      <h2>{title}</h2>
      {body && <p>{body}</p>}
      {children && <div className="mk-empty-actions">{children}</div>}
    </div>
  );
}

/** Shows the right message when no project is open, the server lost it, or the API is down. */
export function ProjectGate({status, error, children}: {status: ProjectStatus; error?: string; children: ReactNode}) {
  const {p} = useShellLang();
  const links = (
    <>
      <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace"><Icon name="chat" size={18} />{p.common.goChat}</a>
      <a className="mk-btn mk-btn-ghost mk-btn-sm" href="/projects"><Icon name="folder" size={18} />{p.common.goProjects}</a>
    </>
  );
  if (status === 'loading') return <LoadingBlock label={p.common.loading} />;
  if (status === 'none') return <EmptyState icon="folder" title={p.common.noProjectTitle} body={p.common.noProjectBody}>{links}</EmptyState>;
  if (status === 'missing') return <EmptyState icon="history" title={p.common.missingTitle} body={p.common.missingBody}>{links}</EmptyState>;
  if (status === 'error') return <EmptyState icon="globe" title={p.common.errorTitle} body={error}>{links}</EmptyState>;
  return <>{children}</>;
}

export const appName = (spec: {meta?: {name?: string}} | null | undefined) => spec?.meta?.name?.trim() || '';

/** What a disabled feature still needs before it can be connected (other members' tasks). */
export function NeedsCard({items, id = 'mk-needs'}: {items: string[]; id?: string}) {
  const {f} = useShellLang();
  return (
    <section className="mk-card mk-needs" id={id}>
      <h2 className="mk-card-title"><Icon name="layers" size={18} />{f.needs.title}</h2>
      <ul>{items.map(x => <li key={x}>{x}</li>)}</ul>
    </section>
  );
}
