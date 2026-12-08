'use client';
// 3.2/3.4: AI chat workspace. Chat and edit panel on one side, the prototype iframe in a phone frame on the other.
// The chat continues after the first prototype (edits, questions, choices as buttons) and comes back after a reload.
import {useCallback, useEffect, useRef, useState} from 'react';
import ImpactCard from '../../components/ImpactCard';
import StyleCard from '../../components/StyleCard';
import ReferenceUpload from '../../components/ReferenceUpload';
import EditPanel from '../../components/EditPanel';
import ProjectJourney from '../../components/platform/ProjectJourney';
import ProjectSummary from '../../components/platform/ProjectSummary';
import Icon from '../../components/platform/Icon';
import {Dots} from '../../components/platform/Loading';
import {PageHeader, StateBadge, appName} from '../../components/platform/PageParts';
import {createIntakeSession, getMessages, getSession, listStudios, sendMessage, type LookDirection, type SessionView, type Studio,
  type ThemeDetails} from '../../lib/api';
import {BRIEF_PAGE, startBrief} from '../../lib/brief';
import {BRIEF_TEXT} from '../../lib/briefText';
import {PICKED_STUDIO, currentProjectId, rememberProject} from '../../lib/projects';
import type {AppSpec} from '../../lib/contracts';
import {isFromPreview, type ToPreview} from '../../lib/previewBridge';
import {useShellLang} from '../../lib/usePlatformLang';

type Line = {who: 'you' | 'bot'; text: string; route?: string; choices?: string[]; directions?: LookDirection[]};
const OPEN = new Set(['intake', 'clarifying', 'editing', 'diagnosing']);

export default function Workspace() {
  const {f, t, a, lang} = useShellLang();
  const w = f.workspace;
  const rb = BRIEF_TEXT[lang];
  const [sector, setSector] = useState<'app_maker' | 'real_estate'>('app_maker');
  const [allStudios, setAllStudios] = useState<Studio[] | null>(null);
  const studios = allStudios ? allStudios.filter(x => (x.sector ?? 'app_maker') === sector) : null;
  const [picked, setPicked] = useState('');
  const activeSession = useRef<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const logEnd = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<{id: string; state: string; mode: string; studio?: Studio | null} | null>(null);
  const [pending,setPending] = useState<SessionView['pending']>(null);
  const [spec, setSpec] = useState<AppSpec | null>(null);
  const [version, setVersion] = useState<number | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState<{text: string; route?: string}>({text: ''});
  const [log, setLog] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [chat, setChat] = useState('');
  const [view, setView] = useState<'app' | 'chat'>('app');  // phones: one panel at a time (layout only)
  const say = useCallback((text: string) => setNote({text}), []);

  // A look waiting for the client's OK (a picked direction or reference screenshots) is drawn on the phone
  // right away, so they judge it by seeing it; confirm applies it, cancel draws the saved look again.
  const preview = spec && pending && pending.kind !== 'impact' && pending.details.theme
    ? {...spec, theme: {...spec.theme, ...pending.details.theme}} : spec;
  const pushSpec = useCallback(() => {
    if (!preview || !frame.current?.contentWindow) return;
    const msg: ToPreview = {type: 'mudrik:spec', spec: preview, editMode, selectedId};
    frame.current.contentWindow.postMessage(msg, window.location.origin);
  }, [preview, editMode, selectedId]);

  useEffect(() => { pushSpec(); }, [pushSpec]);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !isFromPreview(event.data)) return;
      if (event.data.type === 'mudrik:ready') pushSpec();
      else setSelectedId(event.data.componentId);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [pushSpec]);
  useEffect(() => { logEnd.current?.scrollIntoView({block: 'nearest'}); }, [log]);

  const onChange = useCallback((view: SessionView, message: string) => {
    if (view.id !== activeSession.current) return;
    if (view.spec) setSpec(view.spec);
    setPending(view.pending);
    setVersion(view.version);
    setSession(s => (s ? {...s, state: view.state} : s));
    say(message);
  }, [say]);

  // The studio a new project is made for: the one from its /start/<studio> link, else the client picks.
  useEffect(() => {
    listStudios().then(list => {
      setAllStudios(list);
      const saved = list.find(x => x.slug === window.localStorage.getItem(PICKED_STUDIO));
      if (saved) { setSector(saved.sector === 'real_estate' ? 'real_estate' : 'app_maker'); setPicked(saved.slug); }
      else { const apps = list.filter(x => (x.sector ?? 'app_maker') === 'app_maker'); setPicked(apps.length === 1 ? apps[0].slug : ''); }
    }).catch(() => setAllStudios([]));
  }, []);
  const pick = (slug: string) => { setPicked(slug); window.localStorage.setItem(PICKED_STUDIO, slug); };
  // RE-O2: the App Maker | Real estate switch. Same page, same sign-in; a design office starts a villa brief.
  const switchSector = (next: 'app_maker' | 'real_estate') => {
    setSector(next);
    const list = (allStudios ?? []).filter(x => (x.sector ?? 'app_maker') === next);
    setPicked(list.length === 1 ? list[0].slug : '');
  };
  const startVilla = async () => {
    setBusy(true);
    try { const brief = await startBrief(picked); window.location.assign(BRIEF_PAGE(brief.id)); }
    catch (e) { say(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };

  // Reopen the project the other platform pages are showing (projects, preview, editor, versions).
  useEffect(() => {
    const id = currentProjectId();
    if (!id || activeSession.current) return;
    getSession(id).then(view => {
      if (activeSession.current) return;
      activeSession.current = view.id; setSession({id: view.id, state: view.state, mode: view.mode, studio: view.studio});
      setSpec(view.spec); setVersion(view.version); setPending(view.pending ?? null);
      return getMessages(view.id).then(({messages}) => {
        if (activeSession.current !== view.id) return;
        setLog(messages.map(m => ({who: m.role === 'client' ? 'you' : 'bot', text: m.text, route: m.route ?? undefined,
                                   choices: m.choices, directions: m.directions})));
      });
    }).catch(() => { /* gone (server restarted) or API down: start fresh */ });
  }, []);

  const begin = async (make: () => Promise<SessionView>, message: string) => {
    setBusy(true);
    try {
      const s = await make();
      activeSession.current = s.id; rememberProject(s.id); setPending(null); setSession({id: s.id, state: s.state, mode: s.mode, studio: s.studio});
      setSpec(s.spec); setVersion(s.spec ? s.spec.spec_version : null); setSelectedId(null);
      setLog([{who: 'bot', text: message}]); say(message);
    } catch (e) { say(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const send = async (typed?: string) => {
    const text = (typed ?? chat).trim();
    if (!session || !text) return;
    setBusy(true); setLog(l => [...l, {who: 'you', text}]);
    try {
      const r = await sendMessage(session.id, text, spec ? selectedId : null);
      setSession(s => (s ? {...s, state: r.state} : s));
      if (r.spec) { setSpec(r.spec); setVersion(r.version); }
      setPending(r.pending ?? null);
      setLog(l => [...l, {who: 'bot', text: r.reply, route: r.route, choices: r.choices, directions: r.directions}]);
      setNote({text: ''}); if (typed === undefined) setChat('');
    } catch (err) { say(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  };
  const canChat = !!session && OPEN.has(session.state) && !pending;
  const lastBot = log.reduce((at, line, i) => (line.who === 'bot' ? i : at), -1);

  const name = appName(spec);
  return (
    <main className="mk-page mk-ws">
      <PageHeader title={t.nav.chat} subtitle={w.subtitle} actions={
        <>
          <div className="mk-segment" role="group" aria-label={rb.sectorHint} data-section="sector-switch">
            <button type="button" aria-pressed={sector === 'app_maker'} data-sector="app_maker" onClick={() => switchSector('app_maker')}>
              <Icon name="phone" size={16} /><span>{rb.sector.app}</span></button>
            <button type="button" aria-pressed={sector === 'real_estate'} data-sector="real_estate" onClick={() => switchSector('real_estate')}>
              <Icon name="building" size={16} /><span>{rb.sector.villa}</span></button>
          </div>
          <label className="mk-field mk-studio-pick">
            <span className="mk-sr">{a.chooseStudio}</span>
            <select value={picked} onChange={e => pick(e.target.value)} data-action="studio" aria-label={a.chooseStudio} disabled={busy || !studios?.length}>
              <option value="">{studios && !studios.length ? a.noStudios : a.chooseStudio}</option>
              {(studios ?? []).map(x => <option key={x.slug} value={x.slug} title={x.summary}>{x.name}</option>)}
            </select>
          </label>
          {sector === 'real_estate' ? (
            <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="new-brief" disabled={busy || !picked}
              title={picked ? undefined : a.pickFirst} onClick={() => void startVilla()}><Icon name="plus" size={18} />{rb.newBrief}</button>
          ) : (
            <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="new-chat" disabled={busy || !picked}
              title={picked ? undefined : a.pickFirst} onClick={() => begin(() => createIntakeSession(picked), w.started)}><Icon name="plus" size={18} />{w.newChat}</button>
          )}
        </>
      } />
      {session && <ProjectJourney state={session.state} compact />}
      {spec && (
        <div className="mk-segment mk-view-switch" role="group" aria-label={w.tools}>
          <button type="button" aria-pressed={view === 'app'} onClick={() => setView('app')}><Icon name="phone" size={16} /><span>{w.prototype}</span></button>
          <button type="button" aria-pressed={view === 'chat'} onClick={() => setView('chat')}><Icon name="chat" size={16} /><span>{t.nav.chat}</span></button>
        </div>
      )}
      <div className="mk-ws-grid" data-view={spec ? view : 'chat'}>
        <section className="mk-ws-side">
          <div className="mk-card mk-ws-chat">
            {session ? (
              <div className="mk-ws-meta">
                <span className="mk-avatar"><Icon name="spark" size={18} /></span>
                <div>
                  <strong>{name || f.workspace.session}</strong>
                  <small className="mk-muted">{session.studio ? <bdi>{session.studio.name}</bdi> : <bdi>{session.id.slice(0, 8)}</bdi>}</small>
                </div>
                <span className="mk-spacer" />
                <StateBadge state={session.state} />
                <span className="mk-badge">{w.mode[session.mode] ?? session.mode}</span>
                {version !== null && <span className="mk-badge"><bdi>v{version}</bdi></span>}
              </div>
            ) : (
              <div className="mk-ws-welcome">
                <span className="mk-feature-icon"><Icon name="chat" size={24} /></span>
                <h2>{w.welcomeTitle}</h2>
                <p className="mk-muted">{w.welcomeBody}</p>
                {!picked && <p className="mk-note"><Icon name="building" size={14} />{a.pickFirst}</p>}
              </div>
            )}
            {log.length > 0 && (
              <ol className="mk-ws-log" aria-live="polite">
                {log.map((line, i) => (
                  <li key={i} data-who={line.who} data-route={line.route}>
                    <small>{line.who === 'you' ? w.you : w.assistant}</small>
                    {line.route && w.routes[line.route] && <span className="mk-badge">{w.routes[line.route]}</span>}
                    <p dir="auto">{line.text}</p>
                    {i === lastBot && canChat && !!line.choices?.length && (
                      <div className="mk-chips mk-ws-choices" role="group">
                        {line.choices.map(c => {
                          const look = line.directions?.find(d => d.title_ar === c || d.title_en === c);
                          return (
                            <button key={c} type="button" className="mk-chip" data-action="choice" data-style={look?.style_id} disabled={busy}
                              onClick={() => void send(c)}>
                              {look?.theme.primary && <span className="mk-swatch" aria-hidden="true"
                                style={{background: `linear-gradient(135deg, ${look.theme.primary} 55%, ${look.theme.background ?? look.theme.primary} 55%)`}} />}
                              <bdi>{c}</bdi>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </li>
                ))}
                {busy && log[log.length - 1]?.who === 'you' && (
                  <li data-who="bot" className="mk-typing"><small>{w.assistant}</small><Dots label={w.thinking} /></li>
                )}
                <div ref={logEnd} />
              </ol>
            )}
            {session && !canChat && !pending && spec && <p className="mk-note"><Icon name="layers" size={14} />{w.locked}</p>}
            {canChat && (
              <form className="mk-composer" onSubmit={e => { e.preventDefault(); void send(); }}>
                <input value={chat} onChange={e => setChat(e.target.value)} dir="auto" data-section="chat-input"
                  placeholder={!spec ? w.placeholder : selectedId ? w.editSelected(selectedId) : w.editPlaceholder}
                  aria-label={!spec ? w.placeholder : w.editPlaceholder} />
                <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" data-action="send-chat" disabled={busy || !chat.trim()}
                  aria-label={w.send}><Icon name="arrow" size={18} /><span>{w.send}</span></button>
              </form>
            )}
            <p role="status" className="mk-ws-note">{note.text}</p>
          </div>
          {session && spec && version !== null && !pending && (
            <div className="mk-card mk-legacy">
              <EditPanel key={session.id} sessionId={session.id} spec={spec} version={version} editMode={editMode}
                onEditMode={on => { setEditMode(on); if (!on) setSelectedId(null); }}
                selectedId={selectedId} onClearSelection={() => setSelectedId(null)} onChange={onChange} onNote={say} />
            </div>
          )}
          {session && version !== null && pending?.kind === 'style' && (
            <StyleCard key={pending.id} sessionId={session.id} version={version} lang={lang === 'ar' ? 'ar' : 'en'}
              pending={pending as typeof pending & {details: ThemeDetails}} onChange={onChange} onNote={say} />
          )}
          {session && version !== null && pending?.kind !== 'style' && (pending || session.state === 'editing') && (
            <div className="mk-legacy mk-ws-team">
              {pending
                ? <ImpactCard key={pending.id} sessionId={session.id} version={version} pending={pending} onChange={onChange} onNote={say}/>
                : <ReferenceUpload key={session.id} sessionId={session.id} version={version} onChange={onChange} onNote={say}/>}
              <p className="mk-note"><Icon name="layers" size={14} />{w.teamNote}</p>
            </div>
          )}
        </section>
        <section className="mk-stage mk-ws-stage" aria-label={w.prototype}>
          {spec ? <div className="mk-device"><iframe ref={frame} className="phone" title={w.prototype} src="/preview" onLoad={pushSpec} /></div>
            : <div className="mk-device mk-device-empty"><Icon name="phone" size={40} /><p className="mk-muted">{w.noPrototype}</p></div>}
          {spec && (
            <nav className="mk-ws-links" aria-label={w.tools}>
              <a className="mk-chip" href="/app-preview"><Icon name="phone" size={16} />{w.open.preview}</a>
              <a className="mk-chip" href="/editor"><Icon name="pen" size={16} />{w.open.editor}</a>
              <a className="mk-chip" href="/versions"><Icon name="history" size={16} />{w.open.versions}</a>
              <a className="mk-chip" href="/proposal"><Icon name="doc" size={16} />{w.open.proposal}</a>
            </nav>
          )}
        </section>
        {session && spec && (
          <aside className="mk-ws-summary" aria-label={f.proposal.summary}>
            <ProjectSummary sessionId={session.id} spec={spec} version={version} />
          </aside>
        )}
      </div>
    </main>
  );
}
