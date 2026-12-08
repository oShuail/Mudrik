'use client';
// The client's villa brief (real estate, design offices) on the stage: the house in the middle, the numbers
// and the send step on the rails, the chat as a dock; before the brief exists, one question per screen. Small edits apply at once; an area or cost change shows the impact card
// first; a vague message gets options. Then: send to the office (locked until it answers), withdraw,
// reopen after changes, decline or approval (a new approval is needed after any change).
import {useCallback, useEffect, useRef, useState} from 'react';
import AppShell from '../../components/platform/AppShell';
import Icon from '../../components/platform/Icon';
import NeedsBoard from '../../components/realestate/NeedsBoard';
import VillaCard from '../../components/company/VillaCard';
import StageBar from '../../components/stage/StageBar';
import VillaQuestions from '../../components/stage/VillaQuestions';
import {AiLine, Ask, Chips, Composer, Dock, Drawer} from '../../components/stage/Stage';
import {STAGE_TEXT} from '../../lib/stageText';
import HouseViewer from '../../components/realestate/house/HouseViewer';
import {Dots, LoadingBlock, Spinner} from '../../components/platform/Loading';
import {ApiError} from '../../lib/api';
import {
  chooseDesign, decideImpact, fmt, getBrief, pickOption, removeUpload, reopenBrief, restoreBrief, sendBriefMessage, submitBrief,
  undoBrief, uploadToBrief, uploadUrl, withdrawBrief, type BriefView,
} from '../../lib/brief';
import {useBriefText} from '../../lib/briefText';
import {openProject} from '../../lib/projects';

const errorText = (e: unknown) => (e instanceof ApiError ? e.detail : e instanceof Error ? e.message : String(e));

function Thumb({briefId, uid, name, onRemove, removable}: {briefId: string; uid: string; name: string; onRemove: () => void; removable: boolean}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url = '';
    uploadUrl(`/briefs/${briefId}/uploads/${uid}`).then(u => { url = u; setSrc(u); }).catch(() => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [briefId, uid]);
  const {b} = useBriefText();
  return (
    <li className="mk-thumb">
      {src ? <a href={src} target="_blank" rel="noreferrer">{name.toLowerCase().endsWith('.pdf') ? <Icon name="doc" size={28} /> : <img src={src} alt={name} />}</a> : <Icon name="doc" size={28} />}
      <small dir="auto">{name}</small>
      {removable && <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={onRemove}>{b.remove}</button>}
    </li>
  );
}

function Brief() {
  const {b, lang} = useBriefText();
  const st = STAGE_TEXT[lang];
  const [id, setId] = useState<string | null>(null);
  const [view, setView] = useState<BriefView | null>(null);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const [sent, setSent] = useState('');
  const [text, setText] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [drawer, setDrawer] = useState<'chat' | 'details' | null>(null);
  const logRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('id');
    setId(q);
    if (q) openProject(q);
  }, []);
  const load = useCallback(() => { if (id) getBrief(id).then(setView).catch(e => setFailure(errorText(e))); }, [id]);
  useEffect(load, [load]);
  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [view?.messages.length, drawer]);

  const run = async (fn: () => Promise<BriefView | {brief: BriefView}>, what = 'other') => {
    setBusy(true); setDoing(what); setFailure('');
    try { const r = await fn(); setView('brief' in r ? r.brief : r); }
    catch (e) { setFailure(errorText(e)); load(); }
    finally { setBusy(false); setDoing(null); setSent(''); }
  };
  const spin = (what: string, icon: string, size = 16) => (doing === what ? <Spinner size={size} /> : <Icon name={icon} size={size} />);

  if (!id) return <main className="mk-stage-page"><StageBar name={b.pageTitle} /><section className="mk-stage-ask"><h1 className="mk-stage-ask-title">{b.pageTitle}</h1><p className="mk-stage-ask-body">{b.noBrief}</p></section></main>;
  if (!view) return <main className="mk-stage-page">{failure ? <p className="mk-card mk-error" role="alert">{failure}</p> : <LoadingBlock lines={6} block={280} />}</main>;

  const v = view.version;
  const editing = view.state === 'editing';
  const intake = view.state === 'intake' || view.state === 'clarifying';
  const say = async (t: string) => {
    const body = t.trim();
    if (!body) return;
    setSent(body);
    await run(() => sendBriefMessage(view.id, body, v), 'send');
  };
  const sendText = async () => { const t = text; setText(''); await say(t); };
  const sub = view.submission;
  const pending = view.pending;
  const lastAssistant = [...view.messages].reverse().find(m => m.role === 'assistant');
  const office = view.office?.name ?? null;
  const title = view.spec?.meta.title || b.pageTitle;
  const canType = intake || (editing && !pending);

  const options = (m?: typeof lastAssistant) => m && m.options && m.options.length > 0 && editing && m.id === lastAssistant?.id ? (
    <div className="mk-options mk-stage-chips" role="group">
      {m.options.map(o => (
        <button key={o.id} type="button" className="mk-stage-chip" data-option={o.id} disabled={busy}
          onClick={() => run(() => pickOption(view.id, m.id, o.id, v), 'option')}>{lang === 'ar' ? o.text_ar : o.text_en}</button>
      ))}
    </div>
  ) : null;

  const log = (
    <ol className="mk-ws-log" aria-live="polite" ref={logRef}>
      {view.messages.map(m => (
        <li key={m.id} data-who={m.role === 'client' ? 'you' : 'bot'} data-kind={m.kind}>
          <small>{m.role === 'client' ? b.you : b.mudrik}</small>
          <p dir="auto" style={{whiteSpace: 'pre-line'}}>{m.text}</p>
          {options(m)}
        </li>
      ))}
      {doing === 'send' && sent && <li data-who="you" data-kind="sending"><small>{b.you}</small><p dir="auto" style={{whiteSpace: 'pre-line'}}>{sent}</p></li>}
      {(doing === 'send' || doing === 'option') && <li data-who="bot" className="mk-typing"><small>{b.mudrik}</small><Dots label={b.house.thinking} /></li>}
    </ol>
  );
  const composer = (placeholder = b.placeholder) => canType ? (
    <Composer value={text} onChange={setText} onSend={() => void sendText()} placeholder={placeholder} busy={busy} multiline action="send-brief" />
  ) : null;

  const tools = (
    <>
      {view.spec && <a className="mk-stage-tool" href={`/brief/print?id=${encodeURIComponent(view.id)}`} target="_blank" rel="noreferrer" data-action="print"><Icon name="doc" size={16} /><span>{b.print}</span></a>}
      {view.board && <button type="button" className="mk-stage-tool" aria-expanded={drawer === 'details'} onClick={() => setDrawer(d => d === 'details' ? null : 'details')} data-action="open-details"><Icon name="grid" size={16} /><span>{st.hud.details}</span></button>}
      <button type="button" className="mk-stage-tool" aria-expanded={drawer === 'chat'} onClick={() => setDrawer(d => d === 'chat' ? null : 'chat')} data-action="open-chat"><Icon name="chat" size={16} /><span>{st.chat}</span></button>
    </>
  );
  const drawers = (
    <>
      <Drawer open={drawer === 'chat'} onClose={() => setDrawer(null)} title={st.chat}>{log}{drawer === 'chat' && composer()}</Drawer>
      {view.board && view.spec && (
        <Drawer open={drawer === 'details'} onClose={() => setDrawer(null)} title={st.hud.details}>
          <section className="mk-brief-board"><NeedsBoard board={view.board} spec={view.spec} /></section>
        </Drawer>
      )}
    </>
  );
  const banners = (
    <>
      {failure && <p className="mk-card mk-error" role="alert">{failure}</p>}
      {view.access === 'ended' && (
        <section className="mk-stage-card mk-status-banner" data-tone="rejected" data-section="access-ended">
          <span className="mk-feature-icon"><Icon name="close" size={22} /></span>
          <div><h2>{lang === 'ar' ? 'المكتب أغلق الكراسة للتعديل' : 'The office closed this brief for changes'}</h2>
            <p className="mk-muted">{lang === 'ar' ? 'تقدر تشوفها وتطبعها. للتعديل تواصل مع المكتب.' : 'You can view and print it. Contact the office to change it.'}</p></div>
        </section>
      )}
    </>
  );

  // ---- before the brief exists: describe it, or answer the missing details one per screen ---------------
  if (!view.spec) {
    const D = st.describe.villa;
    const asked = lastAssistant?.asked ?? [];
    return (
      <main className="mk-stage-page mk-brief" data-state={view.state} data-mode="ask">
        <StageBar name={office ? D.kicker : title} company={office} sector="real_estate" state={view.state} actions={tools} />
        {banners}
        <div className="mk-stage-ask-grid">
          {intake && asked.length > 0 && view.messages.length > 0 ? (
            <VillaQuestions key={lastAssistant?.id} asked={asked} busy={busy} onSend={t => void say(t)}>
              {busy && <AiLine busy />}
              <details className="mk-stage-card">
                <summary><Icon name="pen" size={15} />{st.question.orType.replace('…', '')}</summary>
                {composer(st.question.orType)}
              </details>
            </VillaQuestions>
          ) : (
            <Ask kicker={D.kicker} title={D.title} body={D.body}>
              {lastAssistant && <AiLine text={lastAssistant.text} />}
              {busy && <AiLine busy />}
              {composer(b.placeholder)}
              {view.messages.length === 0 && (
                <div className="mk-stage-examples">
                  <button type="button" className="mk-stage-chip" data-action="use-example" onClick={() => setText(b.example)}><Icon name="spark" size={14} />{b.useExample}</button>
                  <button type="button" className="mk-stage-chip" data-action="quick-questions" disabled={busy} onClick={() => void say(D.quickSeed)}><Icon name="arrow" size={14} />{D.quick}</button>
                </div>
              )}
            </Ask>
          )}
          <div className="mk-stage-ghost" aria-hidden="true"><div className="mk-stage-ghost-plot">{busy ? <span className="mk-stage-dots"><i /><i /><i /></span> : <Icon name="building" size={44} />}</div></div>
        </div>
        {drawers}
      </main>
    );
  }

  // ---- the stage: the house in the middle, the numbers on the side, the chat as a dock -------------------
  const cost = view.board?.cost;
  const allowed = view.board?.allowed_total_m2;
  const flash = (target: string) => {
    const el = document.querySelector<HTMLElement>(`[data-section=${target}]`);
    el?.scrollIntoView({behavior: 'smooth', block: 'center'});
    el?.classList.remove('mk-flash'); void el?.offsetWidth; el?.classList.add('mk-flash');
  };
  return (
    <main className="mk-stage-page mk-brief" data-state={view.state} data-mode="stage">
      <StageBar name={title} company={office} sector="real_estate" state={view.state} actions={tools} />
      {banners}
      <div className="mk-stage-grid">
        <aside className="mk-stage-rail" aria-label={st.hud.details}>
          {view.board && (
            <div className="mk-stage-hud" data-section="hud">
              <dl>
                <div><dt>{st.hud.area}</dt><dd><bdi>{fmt(view.board.total_m2, lang)}</bdi> <small>{b.m2}</small></dd>
                  {allowed ? <dt>{st.hud.of(fmt(allowed, lang))}</dt> : null}</div>
                {cost && <div><dt>{st.hud.cost}</dt><dd><bdi>{fmt(cost.build.low / 1e6, lang)}–{fmt(cost.build.high / 1e6, lang)}</bdi> <small>{lang === 'ar' ? 'مليون' : 'M'}</small></dd><dt>{st.hud.costSub}</dt></div>}
                {cost?.budget_sar_max ? <div><dt>{st.hud.budget}</dt><dd><bdi>{fmt(cost.budget_sar_max / 1e6, lang)}</bdi> <small>{lang === 'ar' ? 'مليون' : 'M'}</small></dd><dt>{b.budgetCheck[cost.budget_check] ?? ''}</dt></div> : null}
                <div><dt>{lang === 'ar' ? 'العائلة' : 'Family'}</dt><dd><bdi>{view.spec.family.people ?? '–'}</bdi> <small>{lang === 'ar' ? 'أشخاص' : 'people'}</small></dd></div>
              </dl>
              <button type="button" className="mk-stage-chip" onClick={() => setDrawer('details')}><Icon name="grid" size={14} />{st.hud.details}</button>
            </div>
          )}
          {view.office && (view.office_works?.length ?? 0) > 0 && (
            <details className="mk-stage-card mk-office-works" data-section="office-works">
              <summary><Icon name="layers" size={16} />{st.hud.works(view.office.name)}</summary>
              <p className="mk-muted">{lang === 'ar' ? 'أقرب فلل صممها المكتب لطلبك.' : 'The villas this office designed that are closest to yours.'}</p>
              <div className="mk-works-grid mk-works-mini">
                {view.office_works!.map(w => <VillaCard key={w.id} work={w} slug={view.office!.slug} />)}
              </div>
            </details>
          )}
        </aside>

        <section className="mk-stage-center" aria-label={b.preview}>
          <div className="mk-stage-spot" aria-hidden="true" />
          <div className="mk-stage-card mk-house-card mk-stage-house" data-section="house">
            {view.board?.house?.available && view.board.house_options ? (
              <HouseViewer house={view.board.house} options={view.board.house_options} status={view.preview}
                onChoose={editing && !pending ? d => run(() => chooseDesign(view.id, d, v), 'design') : undefined} />
            ) : <p className="mk-iso-empty mk-muted">{b.house.empty}</p>}
          </div>
          {pending && (
            <div className="mk-stage-float mk-stage-card mk-impact" data-section="impact">
              <h3>{b.impactTitle}: {lang === 'ar' ? pending.details.summary_ar : pending.details.summary_en}</h3>
              <table className="mk-board-table">
                <thead><tr><th /><th>{b.before}</th><th>{b.after}</th></tr></thead>
                <tbody>
                  <tr><td>{b.required}</td><td><bdi>{fmt(pending.details.before.total_m2, lang)}</bdi> {b.m2}</td><td><bdi>{fmt(pending.details.after.total_m2, lang)}</bdi> {b.m2}</td></tr>
                  <tr><td>{b.cost}</td><td><bdi>{fmt(pending.details.before.low, lang)}–{fmt(pending.details.before.high, lang)}</bdi></td><td><bdi>{fmt(pending.details.after.low, lang)}–{fmt(pending.details.after.high, lang)}</bdi></td></tr>
                  <tr><td>{b.budget}</td><td>{b.budgetCheck[pending.details.before.budget_check] ?? '–'}</td><td>{b.budgetCheck[pending.details.after.budget_check] ?? '–'}</td></tr>
                  {pending.details.floors.filter(f => f.before_m2 !== f.after_m2).map(f => (
                    <tr key={f.key} className={f.over ? 'mk-over' : undefined}><td>{lang === 'ar' ? f.label_ar : f.label_en}{f.allowed_m2 ? <small> ({b.allowed} {fmt(f.allowed_m2, lang)})</small> : null}</td>
                      <td><bdi>{fmt(f.before_m2, lang)}</bdi></td><td><bdi>{fmt(f.after_m2, lang)}</bdi></td></tr>
                  ))}
                </tbody>
              </table>
              {pending.details.new_flags.map(f => <p key={f.id} className="mk-flag-warn">{lang === 'ar' ? f.text_ar : f.text_en}</p>)}
              <div className="mk-stage-nav">
                <button type="button" className="mk-stage-cta" data-action="confirm-impact" disabled={busy}
                  onClick={() => run(() => decideImpact(view.id, pending.id, 'confirm', v), 'confirm')}>{spin('confirm', 'check')}{b.confirm}</button>
                <button type="button" className="mk-stage-cta mk-stage-cta-ghost" data-action="cancel-impact" disabled={busy}
                  onClick={() => run(() => decideImpact(view.id, pending.id, 'cancel', v))}>{b.cancel}</button>
              </div>
            </div>
          )}
        </section>

        <aside className="mk-stage-rail mk-stage-rail-end">
          {sub?.decision && (
            <div className="mk-stage-card" data-section="office-answer">
              <small className="mk-stage-label">{b.officeAnswer}</small>
              <p><strong>{b.decisions[sub.decision.decision]}</strong>{sub.decision.reason && <>: <bdi>{sub.decision.reason}</bdi></>}</p>
              {sub.comments.length > 0 && <ul className="mk-flist">{sub.comments.map(c => (
                <li key={c.id}><strong>{c.target_type === 'floor' ? b.floors[c.target_id] : c.target_type === 'general' ? b.general : c.target_id}</strong>
                  <span dir="auto">{c.text}</span></li>))}</ul>}
            </div>
          )}

          <div className="mk-stage-card" data-section="brief-actions">
            {editing && !pending && (
              <div className="mk-send">
                <small className="mk-stage-label">{st.reviewTitle}</small>
                <label className="mk-check"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} data-action="reviewed" />{b.reviewed}</label>
                {!confirming ? (
                  <button type="button" className="mk-stage-cta mk-stage-cta-wide" data-action="send-office" disabled={busy || !reviewed}
                    onClick={() => setConfirming(true)}>{office ? st.sendOffice(office) : b.send2office}<Icon name="arrow" size={17} /></button>
                ) : (
                  <div className="mk-confirm" role="alertdialog" aria-label={b.send2office}>
                    <p>{b.lockWarn}</p>
                    <div className="mk-stage-nav">
                      <button type="button" className="mk-stage-cta" data-action="confirm-send" disabled={busy}
                        onClick={async () => { await run(() => submitBrief(view.id, v!, reviewed), 'submit'); setConfirming(false); }}>{doing === 'submit' && <Spinner size={16} />}{b.confirmSend}</button>
                      <button type="button" className="mk-stage-cta mk-stage-cta-ghost" onClick={() => setConfirming(false)}>{b.cancel}</button>
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className="mk-stage-chips">
              {editing && !pending && <button type="button" className="mk-stage-chip" data-action="undo" disabled={busy || (v ?? 0) < 2}
                onClick={() => run(() => undoBrief(view.id, v))}><Icon name="undo" size={14} />{b.undo}</button>}
              {(view.state === 'changes_requested' || view.state === 'declined' || view.state === 'approved') && (
                <button type="button" className="mk-stage-chip" data-action="reopen" disabled={busy}
                  onClick={() => run(() => reopenBrief(view.id, v))}>{view.state === 'approved' ? b.reopenApproved : b.reopen}</button>
              )}
              {view.state === 'submitted' && <button type="button" className="mk-stage-chip" data-action="withdraw" disabled={busy}
                onClick={() => run(() => withdrawBrief(view.id, v!))}>{b.withdraw}</button>}
            </div>
            <details className="mk-versions">
              <summary>{b.versions} · <bdi>{view.versions.length}</bdi></summary>
              <ol>{[...view.versions].reverse().map(x => (
                <li key={x.version}><bdi>v{x.version}</bdi> <span dir="auto">{x.change_summary}</span>
                  {editing && !pending && x.version !== v && <button type="button" className="mk-stage-chip" disabled={busy}
                    onClick={() => run(() => restoreBrief(view.id, x.version, v))}>{b.restore}</button>}</li>))}</ol>
            </details>
          </div>

          <details className="mk-stage-card" data-section="uploads">
            <summary><Icon name="image" size={16} />{st.hud.files} · <bdi>{view.spec.uploads.length}</bdi></summary>
            <p className="mk-note">{b.uploadsNote}</p>
            <ul className="mk-thumbs">
              {view.spec.uploads.map(u => <Thumb key={u.id} briefId={view.id} uid={u.id} name={u.name} removable={editing && !pending}
                onRemove={() => run(() => removeUpload(view.id, u.id, v))} />)}
            </ul>
            {editing && !pending && (
              <div className="mk-stage-chips">
                {(['sketch', 'photo'] as const).map(kind => (
                  <label key={kind} className="mk-stage-chip mk-upload">
                    {spin(`up-${kind}`, 'plus', 14)}{kind === 'sketch' ? b.addSketch : b.addPhoto}
                    <input type="file" hidden accept={kind === 'sketch' ? 'image/jpeg,image/png,image/webp,application/pdf' : 'image/jpeg,image/png,image/webp'}
                      data-upload={kind} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void run(() => uploadToBrief(view.id, kind, file, v), `up-${kind}`); }} />
                  </label>
                ))}
              </div>
            )}
          </details>
        </aside>
      </div>

      <Dock>
        <AiLine text={busy ? undefined : lastAssistant?.text} busy={busy && (doing === 'send' || doing === 'option')}>{options(lastAssistant)}</AiLine>
        {editing && !pending && <Chips items={st.chipsVilla} busy={busy} onPick={t => void say(t)} />}
        <div className="mk-stage-dock-row">
          {drawer !== 'chat' && composer(st.placeholderVilla)}
          {!canType && <p className="mk-stage-locked"><Icon name="layers" size={15} />{pending ? '' : view.state === 'submitted' ? st.locked : ''}</p>}
          {editing && !pending && (
            <button type="button" className="mk-stage-cta" data-action="next-step" onClick={() => flash('brief-actions')}>{st.review}<Icon name="arrow" size={18} /></button>
          )}
          {view.state === 'approved' && (
            <a className="mk-stage-cta" href={`/brief/print?id=${encodeURIComponent(view.id)}`} target="_blank" rel="noreferrer"><Icon name="download" size={17} />{b.print}</a>
          )}
          {sub?.decision && view.state !== 'approved' && view.state !== 'editing' && (
            <button type="button" className="mk-stage-cta mk-stage-cta-ghost" onClick={() => flash('office-answer')}>{b.officeAnswer}</button>
          )}
        </div>
      </Dock>
      {drawers}
    </main>
  );
}

export default function BriefPage() {
  return <AppShell active="chat" requires="client" stage><Brief /></AppShell>;
}
