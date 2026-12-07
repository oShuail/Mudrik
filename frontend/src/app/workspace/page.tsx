'use client';
// 3.2/3.4: AI chat workspace. Chat and edit panel on one side, the prototype iframe in a phone frame on the other.
// The chat log shows only what was sent and answered in this tab: the API has no message-history endpoint.
import {useCallback, useEffect, useRef, useState} from 'react';
import ImpactCard from '../../components/ImpactCard';
import ReferenceUpload from '../../components/ReferenceUpload';
import EditPanel from '../../components/EditPanel';
import Icon from '../../components/platform/Icon';
import {PageHeader, StateBadge, appName} from '../../components/platform/PageParts';
import {createIntakeSession, getSession, listStudios, sendMessage, type SessionView, type Studio} from '../../lib/api';
import {BRIEF_PAGE, startBrief} from '../../lib/brief';
import {BRIEF_TEXT} from '../../lib/briefText';
import {PICKED_STUDIO, currentProjectId, rememberProject} from '../../lib/projects';
import type {AppSpec} from '../../lib/contracts';
import {isFromPreview, type ToPreview} from '../../lib/previewBridge';
import {useShellLang} from '../../lib/usePlatformLang';

type Line = {who: 'you' | 'bot'; text: string; route?: string};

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
  const say = useCallback((text: string) => setNote({text}), []);

  const pushSpec = useCallback(() => {
    if (!spec || !frame.current?.contentWindow) return;
    const msg: ToPreview = {type: 'mudrik:spec', spec, editMode, selectedId};
    frame.current.contentWindow.postMessage(msg, window.location.origin);
  }, [spec, editMode, selectedId]);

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

  const send = async () => {
    if (!session || !chat.trim()) return;
    const text = chat.trim();
    setBusy(true); setLog(l => [...l, {who: 'you', text}]);
    try {
      const r = await sendMessage(session.id, text);
      setSession(s => (s ? {...s, state: r.state} : s));
      if (r.spec) { setSpec(r.spec); setVersion(r.version); }
      setLog(l => [...l, {who: 'bot', text: r.reply, route: r.route}]);
      setNote({text: r.reply, route: r.route}); setChat('');
    } catch (err) { say(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  };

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
      <div className="mk-ws-grid">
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
                  <li key={i} data-who={line.who}>
                    <small>{line.who === 'you' ? w.you : w.assistant}</small>
                    {line.route && w.routes[line.route] && <strong>{w.routes[line.route]}</strong>}
                    <p dir="auto">{line.text}</p>
                    {line.route && <code>{line.route}</code>}
                  </li>
                ))}
                <div ref={logEnd} />
              </ol>
            )}
            {session && !spec && (
              <form className="mk-composer" onSubmit={e => { e.preventDefault(); void send(); }}>
                <input value={chat} onChange={e => setChat(e.target.value)} dir="auto" placeholder={w.placeholder} aria-label={w.placeholder} />
                <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" data-action="send-chat" disabled={busy || !chat.trim()}
                  aria-label={w.send}><Icon name="arrow" size={18} /><span>{w.send}</span></button>
              </form>
            )}
            <p role="status" className="mk-ws-note">
              {note.text}{note.route && <> <code>{note.route}</code></>}
            </p>
          </div>
          {session && spec && version !== null && !pending && (
            <div className="mk-card mk-legacy">
              <EditPanel key={session.id} sessionId={session.id} spec={spec} version={version} editMode={editMode}
                onEditMode={on => { setEditMode(on); if (!on) setSelectedId(null); }}
                selectedId={selectedId} onClearSelection={() => setSelectedId(null)} onChange={onChange} onNote={say} />
            </div>
          )}
          {session && version !== null && (pending || session.state === 'editing') && (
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
      </div>
    </main>
  );
}
