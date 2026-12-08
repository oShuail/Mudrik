'use client';
// Visual editor: element settings (the existing EditPanel: select-to-edit, allowed props, NL edit,
// versions, undo), the prototype in edit mode, and the list of the app's elements to select from.
import {useCallback, useState} from 'react';
import AppShell from '../../components/platform/AppShell';
import ProjectGuide from '../../components/platform/ProjectGuide';
import EditPanel from '../../components/EditPanel';
import Icon from '../../components/platform/Icon';
import PhonePreview from '../../components/platform/PhonePreview';
import {EmptyState, PageHeader, ProjectGate, appName} from '../../components/platform/PageParts';
import type {SessionView} from '../../lib/api';
import type {Component} from '../../lib/contracts';
import {useCurrentProject} from '../../lib/projects';
import {useShellLang} from '../../lib/usePlatformLang';

const TYPE_ICON: Record<string, string> = {
  AppBar: 'layers', BottomTabs: 'grid', TabBar: 'grid', Banner: 'spark', Text: 'doc', Image: 'eye', ProductGrid: 'grid',
  ProductCard: 'folder', ListItem: 'menu', EmptyState: 'folder', PrimaryButton: 'check', TextField: 'pen', OTPInput: 'pen',
  SearchBar: 'search', Toggle: 'settings', QuantityStepper: 'plus', CartSummary: 'cup', PaymentSheet: 'doc', OrderStatusTimeline: 'history',
};
const label = (c: Component) => {
  const v = c.props?.label ?? c.props?.text ?? c.props?.title ?? c.props?.placeholder;
  return typeof v === 'string' && v.trim() ? v : c.id;
};

function Editor() {
  const {p, t} = useShellLang();
  const {session, setSession, status, error} = useCurrentProject();
  const [tab, setTab] = useState<'elements' | 'app'>('elements');
  const [editMode, setEditMode] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const spec = session?.spec ?? null;

  const onChange = useCallback((view: SessionView, message: string) => {
    setSession(s => (s && s.id === view.id ? {...s, ...view, spec: view.spec ?? s.spec} : s));
    setNote(message);
  }, [setSession]);

  const theme = spec?.theme ?? {};
  const themeRows: [string, string | number | undefined, boolean][] = [
    [p.editor.mode, theme.mode, false], [p.editor.primary, theme.primary, true], [p.editor.background, theme.background, true],
    [p.editor.radius, theme.radius, false], [p.editor.font, theme.font, false], [p.editor.density, theme.density, false],
  ];

  return (
    <div className="mk-page">
      <PageHeader title={t.nav.editor} subtitle={p.editor.subtitle} actions={spec && (
        <>
          <span className="mk-badge mk-badge-design"><Icon name="check" size={14} />{p.editor.saved} · <bdi>v{session?.version}</bdi></span>
          <a className="mk-btn mk-btn-ghost mk-btn-sm" href="/app-preview"><Icon name="eye" size={18} />{p.editor.preview}</a>
        </>
      )} />
      <ProjectGate status={status} error={error}>
        {session && <ProjectGuide sector="app_maker" state={session.state} href={session.state === 'declined' ? undefined : '/proposal'} />}
        {!spec || !session || session.version === null ? (
          <EmptyState icon="pen" title={appName(spec) || p.projects.unnamed} body={p.common.noPrototype}>
            <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace"><Icon name="chat" size={18} />{p.common.goChat}</a>
          </EmptyState>
        ) : (
          <div className="mk-editor">
            <section className="mk-card mk-editor-settings mk-legacy" aria-label={p.editor.elementSettings}>
              <h2 className="mk-card-title">{p.editor.elementSettings}</h2>
              {session.pending ? (
                <EmptyState icon="gauge" title={p.editor.pendingTitle} body={p.editor.pendingBody}>
                  <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace"><Icon name="chat" size={18} />{p.common.goChat}</a>
                </EmptyState>
              ) : (
                <EditPanel key={session.id} sessionId={session.id} spec={spec} version={session.version} editMode={editMode}
                  onEditMode={on => { setEditMode(on); if (!on) setSelectedId(null); }}
                  selectedId={selectedId} onClearSelection={() => setSelectedId(null)} onChange={onChange} onNote={setNote} />
              )}
              <p className="mk-muted" role="status">{note}</p>
            </section>

            <div className="mk-stage">
              <PhonePreview spec={spec} editMode={editMode && !session.pending} selectedId={selectedId} onSelect={setSelectedId} title={appName(spec)} />
            </div>

            <section className="mk-card mk-editor-elements">
              <div className="mk-tabs mk-tabs-fill" role="tablist">
                <button type="button" role="tab" aria-selected={tab === 'elements'} onClick={() => setTab('elements')}>{p.editor.elements}</button>
                <button type="button" role="tab" aria-selected={tab === 'app'} onClick={() => setTab('app')}>{p.editor.appProps}</button>
              </div>
              {tab === 'elements' ? (
                <>
                  {spec.screens.map(screen => (
                    <div key={screen.id} className="mk-el-group">
                      <p className="mk-label"><bdi>{screen.title || screen.id}</bdi></p>
                      <ul>
                        {(screen.components ?? []).map(c => (
                          <li key={c.id}>
                            <button type="button" className="mk-el" aria-pressed={selectedId === c.id}
                              onClick={() => { setEditMode(true); setSelectedId(c.id); }}>
                              <Icon name={TYPE_ICON[c.type] ?? 'grid'} size={18} />
                              <span><bdi>{label(c)}</bdi><small>{c.type}</small></span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  <p className="mk-note"><Icon name="plus" size={16} />{p.editor.addNote}</p>
                </>
              ) : (
                <>
                  <p className="mk-label">{p.common.readOnly}</p>
                  <dl className="mk-props">
                    {themeRows.map(([k, v, swatch]) => (
                      <div key={k}><dt>{k}</dt><dd>{swatch && typeof v === 'string' && <i style={{background: v}} />}<bdi>{v ?? '—'}</bdi></dd></div>
                    ))}
                  </dl>
                  <p className="mk-note"><Icon name="spark" size={16} />{p.editor.themeNote}</p>
                </>
              )}
            </section>
          </div>
        )}
      </ProjectGate>
    </div>
  );
}

export default function EditorPage() {
  return <AppShell active="editor" requires="client" stage><Editor /></AppShell>;
}
