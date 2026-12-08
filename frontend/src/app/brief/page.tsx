'use client';
// The client's villa brief (real estate, design offices): chat on one side; the needs board and the
// design preview on the other. Small edits apply at once; an area or cost change shows the impact card
// first; a vague message gets options. Then: send to the office (locked until it answers), withdraw,
// reopen after changes, decline or approval (a new approval is needed after any change).
import {useCallback, useEffect, useRef, useState} from 'react';
import AppShell from '../../components/platform/AppShell';
import Icon from '../../components/platform/Icon';
import {PageHeader} from '../../components/platform/PageParts';
import NeedsBoard from '../../components/realestate/NeedsBoard';
import VillaCard from '../../components/company/VillaCard';
import ProjectGuide from '../../components/platform/ProjectGuide';
import HouseViewer from '../../components/realestate/house/HouseViewer';
import {Dots, LoadingBlock, Spinner} from '../../components/platform/Loading';
import {ApiError} from '../../lib/api';
import {
  chooseDesign, decideImpact, fmt, getBrief, pickOption, removeUpload, reopenBrief, restoreBrief, sendBriefMessage, submitBrief,
  undoBrief, uploadToBrief, uploadUrl, withdrawBrief, type BriefView,
} from '../../lib/brief';
import {useBriefText} from '../../lib/briefText';
import {openProject} from '../../lib/projects';
import {useShellLang} from '../../lib/usePlatformLang';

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
  const shell = useShellLang();
  const [panel, setPanel] = useState<'house' | 'chat'>('house');  // phones: one panel at a time (layout only)
  const [id, setId] = useState<string | null>(null);
  const [view, setView] = useState<BriefView | null>(null);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const [sent, setSent] = useState('');
  const [text, setText] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const logRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('id');
    setId(q);
    if (q) openProject(q);
  }, []);
  const load = useCallback(() => { if (id) getBrief(id).then(setView).catch(e => setFailure(errorText(e))); }, [id]);
  useEffect(load, [load]);
  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [view?.messages.length]);

  const run = async (fn: () => Promise<BriefView | {brief: BriefView}>, what = 'other') => {
    setBusy(true); setDoing(what); setFailure('');
    try { const r = await fn(); setView('brief' in r ? r.brief : r); }
    catch (e) { setFailure(errorText(e)); load(); }
    finally { setBusy(false); setDoing(null); setSent(''); }
  };
  const spin = (what: string, icon: string, size = 16) => (doing === what ? <Spinner size={size} /> : <Icon name={icon} size={size} />);

  if (!id) return <div className="mk-page"><PageHeader title={b.pageTitle} subtitle={b.pageSub} /><p className="mk-card mk-muted">{b.noBrief}</p></div>;
  if (!view) return <div className="mk-page">{failure ? <p className="mk-card mk-error" role="alert">{failure}</p> : <LoadingBlock lines={6} block={280} />}</div>;

  const v = view.version;
  const editing = view.state === 'editing';
  const intake = view.state === 'intake' || view.state === 'clarifying';
  const sendText = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    setSent(t);
    await run(() => sendBriefMessage(view.id, t, v), 'send');
  };
  const sub = view.submission;
  const pending = view.pending;
  const lastAssistant = [...view.messages].reverse().find(m => m.role === 'assistant');

  return (
    <div className="mk-page mk-brief" data-state={view.state}>
      <PageHeader title={view.spec?.meta.title || b.pageTitle} subtitle={view.office ? view.office.name : b.pageSub} actions={
        view.spec ? <a className="mk-btn mk-btn-ghost mk-btn-sm" href={`/brief/print?id=${encodeURIComponent(view.id)}`} target="_blank" rel="noreferrer" data-action="print"><Icon name="doc" size={16} />{b.print}</a> : null
      } />
      {failure && <p className="mk-card mk-error" role="alert">{failure}</p>}
      {view.access === 'ended' && (
        <section className="mk-card mk-status-banner" data-tone="rejected" data-section="access-ended">
          <span className="mk-feature-icon"><Icon name="close" size={22} /></span>
          <div><h2>{lang === 'ar' ? 'المكتب أغلق الكراسة للتعديل' : 'The office closed this brief for changes'}</h2>
            <p className="mk-muted">{lang === 'ar' ? 'تقدر تشوفها وتطبعها. للتعديل تواصل مع المكتب.' : 'You can view and print it. Contact the office to change it.'}</p></div>
        </section>
      )}
      <ProjectGuide sector="real_estate" state={view.state}
        href={view.state === 'approved' ? `/brief/print?id=${encodeURIComponent(view.id)}` : undefined}
        onAction={view.state === 'approved' ? undefined : () => {
          const target = view.state === 'editing' ? 'brief-actions' : 'office-answer';
          setPanel('chat');
          setTimeout(() => {
            const el = document.querySelector<HTMLElement>(`[data-section=${target}]`);
            el?.scrollIntoView({behavior: 'smooth', block: 'center'});
            el?.classList.remove('mk-flash'); void el?.offsetWidth; el?.classList.add('mk-flash');
          }, 60);
        }} />
      {view.spec && (
        <div className="mk-segment mk-view-switch" role="group" aria-label={b.pageTitle}>
          <button type="button" aria-pressed={panel === 'house'} onClick={() => setPanel('house')}><Icon name="building" size={16} /><span>{b.preview}</span></button>
          <button type="button" aria-pressed={panel === 'chat'} onClick={() => setPanel('chat')}><Icon name="chat" size={16} /><span>{shell.t.nav.chat}</span></button>
        </div>
      )}
      <div className="mk-brief-grid" data-view={view.spec ? panel : 'chat'}>
        <section className="mk-brief-side">
          <div className="mk-card mk-ws-chat">
            {view.messages.length === 0 && (
              <div className="mk-ws-welcome">
                <span className="mk-feature-icon"><Icon name="building" size={24} /></span>
                <p className="mk-muted">{b.welcome}</p>
                <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="use-example" onClick={() => setText(b.example)}>{b.useExample}</button>
              </div>
            )}
            <ol className="mk-ws-log" aria-live="polite" ref={logRef}>
              {view.messages.map(m => (
                <li key={m.id} data-who={m.role === 'client' ? 'you' : 'bot'} data-kind={m.kind}>
                  <small>{m.role === 'client' ? b.you : b.mudrik}</small>
                  <p dir="auto" style={{whiteSpace: 'pre-line'}}>{m.text}</p>
                  {m.options && m.options.length > 0 && editing && m.id === lastAssistant?.id && (
                    <div className="mk-options" role="group">
                      {m.options.map(o => (
                        <button key={o.id} type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-option={o.id} disabled={busy}
                          onClick={() => run(() => pickOption(view.id, m.id, o.id, v), 'option')}>{lang === 'ar' ? o.text_ar : o.text_en}</button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
              {doing === 'send' && sent && <li data-who="you" data-kind="sending"><small>{b.you}</small><p dir="auto" style={{whiteSpace: 'pre-line'}}>{sent}</p></li>}
              {(doing === 'send' || doing === 'option') && <li data-who="bot" className="mk-typing"><small>{b.mudrik}</small><Dots label={b.house.thinking} /></li>}
            </ol>
            {pending && (
              <div className="mk-impact" data-section="impact">
                <h3>{b.impactTitle}: {lang === 'ar' ? pending.details.summary_ar : pending.details.summary_en}</h3>
                <table className="mk-board-table">
                  <thead><tr><th /><th>{b.before}</th><th>{b.after}</th></tr></thead>
                  <tbody>
                    <tr><td>{b.required}</td><td><bdi>{fmt(pending.details.before.total_m2, lang)}</bdi> {b.m2}</td><td><bdi>{fmt(pending.details.after.total_m2, lang)}</bdi> {b.m2}</td></tr>
                    <tr><td>{b.cost}</td><td><bdi>{fmt(pending.details.before.low, lang)}–{fmt(pending.details.before.high, lang)}</bdi></td><td><bdi>{fmt(pending.details.after.low, lang)}–{fmt(pending.details.after.high, lang)}</bdi></td></tr>
                    <tr><td>{b.budget}</td><td>{b.budgetCheck[pending.details.before.budget_check] ?? '—'}</td><td>{b.budgetCheck[pending.details.after.budget_check] ?? '—'}</td></tr>
                    {pending.details.floors.filter(f => f.before_m2 !== f.after_m2).map(f => (
                      <tr key={f.key} className={f.over ? 'mk-over' : undefined}><td>{lang === 'ar' ? f.label_ar : f.label_en}{f.allowed_m2 ? <small> ({b.allowed} {fmt(f.allowed_m2, lang)})</small> : null}</td>
                        <td><bdi>{fmt(f.before_m2, lang)}</bdi></td><td><bdi>{fmt(f.after_m2, lang)}</bdi></td></tr>
                    ))}
                  </tbody>
                </table>
                {pending.details.new_flags.map(f => <p key={f.id} className="mk-flag-warn">{lang === 'ar' ? f.text_ar : f.text_en}</p>)}
                <div className="mk-admin-actions">
                  <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="confirm-impact" disabled={busy}
                    onClick={() => run(() => decideImpact(view.id, pending.id, 'confirm', v), 'confirm')}>{spin('confirm', 'check')}{b.confirm}</button>
                  <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="cancel-impact" disabled={busy}
                    onClick={() => run(() => decideImpact(view.id, pending.id, 'cancel', v))}>{b.cancel}</button>
                </div>
              </div>
            )}
            {(intake || (editing && !pending)) && (
              <form className="mk-composer" onSubmit={e => { e.preventDefault(); void sendText(); }}>
                <textarea value={text} onChange={e => setText(e.target.value)} dir="auto" rows={2} placeholder={b.placeholder} aria-label={b.placeholder}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendText(); } }} />
                <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" data-action="send-brief" disabled={busy || !text.trim()}>
                  {spin('send', 'arrow', 18)}<span>{b.send}</span></button>
              </form>
            )}
          </div>

          {sub?.decision && (
            <div className="mk-card" data-section="office-answer">
              <h2 className="mk-card-title">{b.officeAnswer}</h2>
              <p><strong>{b.decisions[sub.decision.decision]}</strong>{sub.decision.reason && <>: <bdi>{sub.decision.reason}</bdi></>}</p>
              {sub.comments.length > 0 && <ul className="mk-flist">{sub.comments.map(c => (
                <li key={c.id}><strong>{c.target_type === 'floor' ? b.floors[c.target_id] : c.target_type === 'general' ? b.general : c.target_id}</strong>
                  <span dir="auto">{c.text}</span></li>))}</ul>}
            </div>
          )}

          {view.spec && (
            <div className="mk-card" data-section="brief-actions">
              <div className="mk-admin-actions">
                {editing && !pending && <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="undo" disabled={busy || (v ?? 0) < 2}
                  onClick={() => run(() => undoBrief(view.id, v))}><Icon name="undo" size={16} />{b.undo}</button>}
                {(view.state === 'changes_requested' || view.state === 'declined' || view.state === 'approved') && (
                  <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="reopen" disabled={busy}
                    onClick={() => run(() => reopenBrief(view.id, v))}>{view.state === 'approved' ? b.reopenApproved : b.reopen}</button>
                )}
                {view.state === 'submitted' && <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="withdraw" disabled={busy}
                  onClick={() => run(() => withdrawBrief(view.id, v!))}>{b.withdraw}</button>}
              </div>
              {editing && !pending && (
                <div className="mk-send">
                  <label className="mk-check"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} data-action="reviewed" />{b.reviewed}</label>
                  {!confirming ? (
                    <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="send-office" disabled={busy || !reviewed}
                      onClick={() => setConfirming(true)}><Icon name="arrow" size={16} />{b.send2office}</button>
                  ) : (
                    <div className="mk-confirm" role="alertdialog" aria-label={b.send2office}>
                      <p>{b.lockWarn}</p>
                      <div className="mk-admin-actions">
                        <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="confirm-send" disabled={busy}
                          onClick={async () => { await run(() => submitBrief(view.id, v!, reviewed), 'submit'); setConfirming(false); }}>{doing === 'submit' && <Spinner size={16} />}{b.confirmSend}</button>
                        <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" onClick={() => setConfirming(false)}>{b.cancel}</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <details className="mk-versions">
                <summary>{b.versions} · <bdi>{view.versions.length}</bdi></summary>
                <ol>{[...view.versions].reverse().map(x => (
                  <li key={x.version}><bdi>v{x.version}</bdi> <span dir="auto">{x.change_summary}</span>
                    {editing && !pending && x.version !== v && <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" disabled={busy}
                      onClick={() => run(() => restoreBrief(view.id, x.version, v))}>{b.restore}</button>}</li>))}</ol>
              </details>
            </div>
          )}

          {view.spec && (
            <div className="mk-card" data-section="uploads">
              <h2 className="mk-card-title">{b.uploads}</h2>
              <p className="mk-note">{b.uploadsNote}</p>
              <ul className="mk-thumbs">
                {view.spec.uploads.map(u => <Thumb key={u.id} briefId={view.id} uid={u.id} name={u.name} removable={editing && !pending}
                  onRemove={() => run(() => removeUpload(view.id, u.id, v))} />)}
              </ul>
              {editing && !pending && (
                <div className="mk-admin-actions">
                  {(['sketch', 'photo'] as const).map(kind => (
                    <label key={kind} className="mk-btn mk-btn-ghost mk-btn-sm mk-upload">
                      {spin(`up-${kind}`, 'plus')}{kind === 'sketch' ? b.addSketch : b.addPhoto}
                      <input type="file" hidden accept={kind === 'sketch' ? 'image/jpeg,image/png,image/webp,application/pdf' : 'image/jpeg,image/png,image/webp'}
                        data-upload={kind} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void run(() => uploadToBrief(view.id, kind, file, v), `up-${kind}`); }} />
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="mk-brief-main">
          {view.board && view.spec ? (
            <>
              <div className="mk-card mk-house-card" data-section="house">
                <h2 className="mk-card-title"><Icon name="building" size={18} /> {b.preview}</h2>
                {view.board.house?.available && view.board.house_options ? (
                  <HouseViewer house={view.board.house} options={view.board.house_options} status={view.preview}
                    onChoose={editing && !pending ? d => run(() => chooseDesign(view.id, d, v), 'design') : undefined} />
                ) : <p className="mk-iso-empty mk-muted">{b.house.empty}</p>}
              </div>
              {view.office && (view.office_works?.length ?? 0) > 0 && (
                <div className="mk-card mk-office-works" data-section="office-works">
                  <h2 className="mk-card-title"><Icon name="layers" size={18} /> {lang === 'ar' ? `من أعمال ${view.office.name}` : `From ${view.office.name}'s work`}</h2>
                  <p className="mk-muted">{lang === 'ar' ? 'أقرب فلل صممها المكتب لطلبك.' : 'The villas this office designed that are closest to yours.'}</p>
                  <div className="mk-works-grid mk-works-mini">
                    {view.office_works!.map(w => <VillaCard key={w.id} work={w} slug={view.office!.slug} />)}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="mk-card mk-device-empty"><Icon name="building" size={40} /><p className="mk-muted">{b.welcome}</p></div>
          )}
        </section>

        {view.board && view.spec && (
          <section className="mk-brief-board mk-card">
            <h2 className="mk-card-title"><Icon name="grid" size={18} /> {b.board}</h2>
            <NeedsBoard board={view.board} spec={view.spec} />
          </section>
        )}
      </div>
    </div>
  );
}

export default function BriefPage() {
  return <AppShell active="chat" requires="client"><Brief /></AppShell>;
}
