'use client';
// 3.2/3.4: AI chat workspace. Chat and edit panel on one side, the prototype iframe in a phone frame on the other.
// The chat continues after the first prototype (edits, questions, choices as buttons) and comes back after a reload.
import {useCallback, useEffect, useRef, useState} from 'react';
import ImpactCard from '../../components/ImpactCard';
import StyleCard from '../../components/StyleCard';
import ReferenceUpload from '../../components/ReferenceUpload';
import EditPanel from '../../components/EditPanel';
import StageBar from '../../components/stage/StageBar';
import {AiLine, Ask, Chips, Composer, Dock, Drawer, Estimate, Option} from '../../components/stage/Stage';
import {STAGE_TEXT} from '../../lib/stageText';
import {LoadingBlock} from '../../components/platform/Loading';
import {GUIDE_TEXT} from '../../lib/guideText';
import Icon from '../../components/platform/Icon';
import {Dots} from '../../components/platform/Loading';
import {appName} from '../../components/platform/PageParts';
import {createIntakeSession, getMessages, getSession, listStudios, sendMessage, uploadReferences, type LookDirection, type SessionView, type Studio,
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
  const [drawer, setDrawer] = useState(false);
  const [goto, setGoto] = useState<{screen: string; n: number} | undefined>(undefined);
  const st = STAGE_TEXT[lang];
  const [restoring, setRestoring] = useState(true);  // reopening the current project: show nothing yet
  const g = GUIDE_TEXT[lang];  // phones: one panel at a time (layout only)
  const say = useCallback((text: string) => setNote({text}), []);

  // A look waiting for the client's OK (a picked direction or reference screenshots) is drawn on the phone
  // right away, so they judge it by seeing it; confirm applies it, cancel draws the saved look again.
  const preview = spec && pending && pending.kind !== 'impact' && pending.details.theme
    ? {...spec, theme: {...spec.theme, ...pending.details.theme}} : spec;
  const pushSpec = useCallback(() => {
    if (!preview || !frame.current?.contentWindow) return;
    const msg: ToPreview = {type: 'mudrik:spec', spec: preview, editMode, selectedId, goto};
    frame.current.contentWindow.postMessage(msg, window.location.origin);
  }, [preview, editMode, selectedId, goto]);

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
      const kind = new URLSearchParams(window.location.search).get('kind');  // from the projects page tiles
      const want = kind === 'villa' ? 'real_estate' : kind === 'app' ? 'app_maker' : null;
      const saved = list.find(x => x.slug === window.localStorage.getItem(PICKED_STUDIO) && (!want || (x.sector ?? 'app_maker') === want));
      if (want && !saved) { const same = list.filter(x => (x.sector ?? 'app_maker') === want); setSector(want); setPicked(same.length === 1 ? same[0].slug : ''); }
      else if (saved) { setSector(saved.sector === 'real_estate' ? 'real_estate' : 'app_maker'); setPicked(saved.slug); }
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
    if (!id || activeSession.current) { setRestoring(false); return; }
    getSession(id).then(view => {
      if (activeSession.current) return;
      activeSession.current = view.id; setSession({id: view.id, state: view.state, mode: view.mode, studio: view.studio});
      setSpec(view.spec); setVersion(view.version); setPending(view.pending ?? null);
      return getMessages(view.id).then(({messages}) => {
        if (activeSession.current !== view.id) return;
        setLog(messages.map(m => ({who: m.role === 'client' ? 'you' : 'bot', text: m.text, route: m.route ?? undefined,
                                   choices: m.choices, directions: m.directions})));
      });
    }).catch(() => { /* gone (server restarted) or API down: start fresh */ }).finally(() => setRestoring(false));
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

  // Pull the session as the server has it now (the reply may have been lost on the way, or took long).
  const syncFromServer = useCallback(async (id: string) => {
    const view = await getSession(id);
    if (activeSession.current !== id) return null;
    setSession(x => (x ? {...x, state: view.state} : x));
    setSpec(view.spec); setVersion(view.version); setPending(view.pending ?? null);
    const {messages} = await getMessages(id);
    if (activeSession.current !== id) return null;
    setLog(messages.map(m => ({who: m.role === 'client' ? 'you' : 'bot', text: m.text, route: m.route ?? undefined,
                               choices: m.choices, directions: m.directions})));
    return view;
  }, []);
  // While the first prototype is being built, check the server every few seconds so the stage never waits on a lost reply.
  useEffect(() => {
    if (!busy || spec || !session) return;
    const id = session.id;
    const timer = setInterval(() => { syncFromServer(id).then(v => { if (v?.spec) setBusy(false); }).catch(() => {}); }, 4000);
    return () => clearInterval(timer);
  }, [busy, spec, session, syncFromServer]);
  // The first prototype arrived: leave the questions and the chat drawer, show the stage.
  useEffect(() => { if (spec) setDrawer(false); }, [spec === null]); // eslint-disable-line react-hooks/exhaustive-deps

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
    } catch (err) {
      // The server may have finished anyway (a long build, a dropped connection): show what it has before giving up.
      const synced = await syncFromServer(session.id).catch(() => null);
      if (!synced) say(err instanceof Error ? err.message : String(err));
    } finally { setBusy(false); }
  };
  const canChat = !!session && OPEN.has(session.state) && !pending;
  const lastBot = log.reduce((at, line, i) => (line.who === 'bot' ? i : at), -1);

  const name = appName(spec);
  const last = lastBot >= 0 ? log[lastBot] : null;
  const jump = (screen: string) => setGoto(g => ({screen, n: (g?.n ?? 0) + 1}));

  const choices = (line: Line | null, big = false) => line && canChat && !!line.choices?.length ? (
    <div className={big ? 'mk-stage-options' : 'mk-chips mk-ws-choices'} role="group">
      {line.choices.map(c => {
        const look = line.directions?.find(d => d.title_ar === c || d.title_en === c);
        const swatch = look?.theme.primary && <span className="mk-swatch" aria-hidden="true"
          style={{background: `linear-gradient(135deg, ${look.theme.primary} 55%, ${look.theme.background ?? look.theme.primary} 55%)`}} />;
        return big ? (
          <Option key={c} title={<bdi>{c}</bdi>} busy={busy} onClick={() => void send(c)} data-action="choice" data-style={look?.style_id} />
        ) : (
          <button key={c} type="button" className="mk-chip" data-action="choice" data-style={look?.style_id} disabled={busy} onClick={() => void send(c)}>
            {swatch}<bdi>{c}</bdi>
          </button>
        );
      })}
    </div>
  ) : null;

  const logList = (
    <ol className="mk-ws-log" aria-live="polite">
      {log.map((line, i) => (
        <li key={i} data-who={line.who} data-route={line.route}>
          <small>{line.who === 'you' ? w.you : w.assistant}</small>
          {line.route && w.routes[line.route] && <span className="mk-badge">{w.routes[line.route]}</span>}
          <p dir="auto">{line.text}</p>
          {i === lastBot && choices(line)}
        </li>
      ))}
      {busy && log[log.length - 1]?.who === 'you' && <li data-who="bot" className="mk-typing"><small>{w.assistant}</small><Dots label={w.thinking} /></li>}
      <div ref={logEnd} />
    </ol>
  );

  if (restoring && !session) return <main className="mk-stage-page"><LoadingBlock lines={4} block={320} /></main>;
  if (!session) {
    return (
      <main className="mk-stage-page mk-stage-start">
        <StageBar name={st.start.kicker} />
        <div className="mk-stage-start-grid">
          <section className="mk-stage-ask" data-section="sector-switch" aria-label={rb.sectorHint}>
            <span className="mk-stage-kicker">{st.start.kicker}</span>
            <h1 className="mk-stage-ask-title">{st.start.what}</h1>
            <div className="mk-stage-kinds">
              {(['app_maker', 'real_estate'] as const).map(k => (
                <button key={k} type="button" className="mk-kind mk-stage-kind" data-sector={k} aria-pressed={sector === k} onClick={() => switchSector(k)}>
                  <span className="mk-kind-icon"><Icon name={k === 'real_estate' ? 'building' : 'phone'} size={26} /></span>
                  <span><strong>{g.start.kinds[k].name}</strong><small>{g.start.kinds[k].body}</small></span>
                  <span className="mk-stage-option-check" aria-hidden="true"><Icon name="check" size={18} /></span>
                </button>
              ))}
            </div>
          </section>
          <section className="mk-stage-ask">
            <h2 className="mk-stage-ask-sub">{st.start.who}</h2>
            {studios === null ? <LoadingBlock lines={2} /> : !studios.length ? <p className="mk-muted">{g.start.none}</p> : (
              <div className="mk-studio-grid mk-stage-studios" role="radiogroup" data-action="studio" aria-label={g.start.pick(sector)}>
                {studios.map(x => (
                  <button key={x.slug} type="button" role="radio" aria-checked={picked === x.slug} data-studio={x.slug}
                    className="mk-studio-card" disabled={busy} onClick={() => pick(x.slug)}>
                    <span className="mk-studio-mark" aria-hidden="true">{x.name.trim().slice(0, 1)}</span>
                    <span className="mk-studio-text"><strong><bdi>{x.name}</bdi></strong>{x.summary && <small><bdi>{x.summary}</bdi></small>}</span>
                    <span className="mk-stage-option-check" aria-hidden="true"><Icon name="check" size={18} /></span>
                  </button>
                ))}
              </div>
            )}
            {sector === 'real_estate' ? (
              <button type="button" className="mk-stage-cta mk-stage-cta-wide" data-action="new-brief" disabled={busy || !picked}
                title={picked ? undefined : a.pickFirst} onClick={() => void startVilla()}>{st.start.go}<Icon name="arrow" size={19} /></button>
            ) : (
              <button type="button" className="mk-stage-cta mk-stage-cta-wide" data-action="new-chat" disabled={busy || !picked}
                title={picked ? undefined : a.pickFirst} onClick={() => begin(() => createIntakeSession(picked), w.started)}>{st.start.go}<Icon name="arrow" size={19} /></button>
            )}
            {!picked && <p className="mk-note"><Icon name="building" size={14} />{a.pickFirst}</p>}
            {note.text && <p role="status" className="mk-ws-note">{note.text}</p>}
          </section>
        </div>
      </main>
    );
  }

  const company = session.studio?.name ?? null;
  // Any question from the assistant before the first prototype is shown as the screen itself, so it can't be missed.
  const asking = !!last && canChat && !spec && (!!last.choices?.length || last.route === 'clarification' || last.route === 'discovery');
  const drawerToggle = (
    <button type="button" className="mk-stage-tool" data-action="open-chat" aria-expanded={drawer} onClick={() => setDrawer(d => !d)}>
      <Icon name="chat" size={17} /><span>{st.chat}</span></button>
  );
  // The chat box inside the drawer: type a message, or attach 1 to 3 screenshots of an app whose look you like.
  const ref = g.ref;
  const canAttach = !busy && !pending && (version === null ? session.state === 'intake' || session.state === 'clarifying'
    : session.state === 'editing');
  const attachImages = async (list: File[]) => {
    if (!list.length) return;
    const bad = list.length > 3 ? ref.tooMany : list.some(x => !['image/png', 'image/jpeg', 'image/webp'].includes(x.type)) ? ref.badType
      : list.some(x => x.size > 6 * 1024 * 1024) ? ref.tooBig : '';
    if (bad) { setLog(l => [...l, {who: 'bot', text: bad}]); return say(bad); }
    setBusy(true);
    setLog(l => [...l, {who: 'you', text: ref.attached(list.length)}]);
    try {
      const view = await uploadReferences(session.id, version, list);
      const note = version === null ? ref.saved(list.length) : ref.review;
      setLog(l => [...l, {who: 'bot', text: note}]);
      onChange(view, note);
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      setLog(l => [...l, {who: 'bot', text: m}]); say(m);
    } finally { setBusy(false); }
  };
  const attachButton = (
    <label className="mk-stage-icon mk-stage-attach" aria-label={ref.attach} title={ref.attach} aria-disabled={!canAttach}>
      <Icon name="plus" size={18} />
      <input type="file" multiple hidden accept="image/png,image/jpeg,image/webp" disabled={!canAttach}
        onChange={e => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; void attachImages(picked); }} />
    </label>
  );
  const drawerEl = (
    <Drawer open={drawer} onClose={() => setDrawer(false)} title={st.chat}>
      <div className="mk-ws-meta">
        <span className="mk-avatar"><Icon name="spark" size={18} /></span>
        <div><strong>{name || f.workspace.session}</strong><small className="mk-muted">{company ? <bdi>{company}</bdi> : <bdi>{session.id.slice(0, 8)}</bdi>}</small></div>
        <span className="mk-spacer" />
        {version !== null && <span className="mk-badge"><bdi>v{version}</bdi></span>}
      </div>
      {logList}
      {canChat && <Composer value={chat} onChange={setChat} onSend={() => void send()} busy={busy} action="send-chat-drawer" attach={attachButton}
        placeholder={spec && selectedId ? w.editSelected(selectedId) : w.placeholder} />}
    </Drawer>
  );

  // ---- before the first version: the idea, then one question per screen ------------------------------
  if (!spec) {
    const D = st.describe.app;
    return (
      <main className="mk-stage-page mk-ws" data-mode="ask">
        <StageBar name={name || D.kicker} company={company} sector="app_maker" state={session.state} actions={drawerToggle} />
        <div className="mk-stage-ask-grid">
          {asking ? (
            <Ask kicker={w.routes.clarification} title={busy ? st.question.building : last!.text} foot={st.question.appAfter}>
              {busy ? <AiLine busy /> : choices(last, true)}
              <Composer value={chat} onChange={setChat} onSend={() => void send()} placeholder={last!.choices?.length ? st.question.orType : w.placeholder} busy={busy} action="send-chat" />
              <ReferenceUpload key={session.id} sessionId={session.id} version={null} onChange={onChange} onNote={say} />
            </Ask>
          ) : (
            <Ask kicker={D.kicker} title={D.title} body={D.body}>
              {last && last.text !== w.started && <AiLine text={last.text} />}
              {busy && <AiLine busy />}
              {canChat && <>
                <Composer value={chat} onChange={setChat} onSend={() => void send()} placeholder={w.placeholder} busy={busy} action="send-chat" />
                <div className="mk-stage-examples">{D.examples.map(x => (
                  <button key={x} type="button" className="mk-stage-chip" onClick={() => setChat(x)}><bdi>{x}</bdi></button>))}</div>
                <ReferenceUpload key={session.id} sessionId={session.id} version={null} onChange={onChange} onNote={say} />
              </>}
            </Ask>
          )}
          <div className="mk-stage-ghost" aria-hidden="true"><div className="mk-stage-ghost-phone">{busy ? <span className="mk-stage-dots"><i /><i /><i /></span> : <Icon name="phone" size={40} />}</div></div>
        </div>
        <p role="status" className="mk-ws-note">{note.text}</p>
        {drawerEl}
      </main>
    );
  }

  // ---- the stage: the app in the middle, the chat as a dock under it ------------------------------------
  return (
    <main className="mk-stage-page mk-ws" data-mode="stage">
      <StageBar name={name || w.session} company={company} sector="app_maker" state={session.state} actions={drawerToggle} />
      <div className="mk-stage-grid">
        <aside className="mk-stage-rail" aria-label={st.screens}>
          <small className="mk-stage-label">{st.screens}</small>
          <ul className="mk-stage-screens">
            {spec.screens.map(sc => (
              <li key={sc.id}><button type="button" onClick={() => jump(sc.id)} data-screen={sc.id}>
                <span className="mk-stage-mini" aria-hidden="true"><i /><i /><i /></span><bdi>{sc.title ?? sc.id}</bdi></button></li>
            ))}
          </ul>
          <nav className="mk-stage-links" aria-label={w.tools}>
            <a href="/app-preview"><Icon name="phone" size={15} />{st.open.preview}</a>
            <a href="/editor"><Icon name="pen" size={15} />{st.open.editor}</a>
            <a href="/versions"><Icon name="history" size={15} />{st.open.versions}</a>
          </nav>
        </aside>
        <section className="mk-stage-center" aria-label={w.prototype}>
          <div className="mk-stage-spot" aria-hidden="true" />
          <div className="mk-device"><iframe ref={frame} className="phone" title={w.prototype} src="/preview" onLoad={pushSpec} /></div>
          {!pending && <p className="mk-stage-hint">{editMode ? <><Icon name="pen" size={14} />{st.tapEdit}</> : <><Icon name="eye" size={14} />{st.tryIt}</>}</p>}
          {session && version !== null && pending && (
            <div className="mk-stage-float" data-kind={pending.kind}>
              {pending.kind === 'style'
                ? <StyleCard key={pending.id} sessionId={session.id} version={version} lang={lang === 'ar' ? 'ar' : 'en'}
                    pending={pending as typeof pending & {details: ThemeDetails}} onChange={onChange} onNote={say} />
                : <ImpactCard key={pending.id} sessionId={session.id} version={version} pending={pending} onChange={onChange} onNote={say} />}
            </div>
          )}
        <Dock>
          <AiLine text={busy ? undefined : last?.text} busy={busy}>{choices(last)}</AiLine>
          {canChat && <Chips items={st.chipsApp} busy={busy} onPick={t => void send(t)} />}
          <div className="mk-stage-dock-row">
            {canChat ? (
              <Composer value={chat} onChange={setChat} onSend={() => void send()} busy={busy} action="send-chat"
                placeholder={selectedId ? w.editSelected(selectedId) : st.placeholderApp} />
            ) : <p className="mk-stage-locked"><Icon name="layers" size={15} />{pending ? '' : st.locked}</p>}
            {session.state !== 'declined' && (
              <a className="mk-stage-cta" href="/proposal" data-action="next-step">{st.review}<Icon name="arrow" size={18} /></a>
            )}
          </div>
          <p role="status" className="mk-ws-note">{note.text}</p>
        </Dock>
        </section>
        <aside className="mk-stage-rail mk-stage-rail-end">
          <Estimate sessionId={session.id} version={version} />
          {version !== null && !pending && (
            <div className="mk-stage-card mk-stage-edit mk-legacy">
              <EditPanel key={session.id} sessionId={session.id} spec={spec} version={version} editMode={editMode}
                onEditMode={on => { setEditMode(on); if (!on) setSelectedId(null); }}
                selectedId={selectedId} onClearSelection={() => setSelectedId(null)} onChange={onChange} onNote={say} />
            </div>
          )}
          {version !== null && !pending && session.state === 'editing' && (
            <details className="mk-stage-card mk-stage-ref" open><summary><Icon name="image" size={16} />{st.reference}</summary>
              <ReferenceUpload key={session.id} sessionId={session.id} version={version} onChange={onChange} onNote={say} /></details>
          )}
        </aside>
      </div>
      {drawerEl}
    </main>
  );
}
