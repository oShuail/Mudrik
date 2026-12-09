'use client';
// RE-O3 and RE-O7: the office reviews a submitted villa brief in the same dashboard and inbox as app
// proposals: the locked board, the preview, the items the Amanah must confirm, the client's uploads and
// notes. It approves the brief and the preview together (a preliminary direction, not a design), asks
// for changes pinned to a floor, a room or a zone block of the preview, or declines with a reason.
import {useEffect, useState, type FormEvent} from 'react';
import Icon from '../platform/Icon';
import NeedsBoard from './NeedsBoard';
import HouseViewer from './house/HouseViewer';
import {ApiError} from '../../lib/api';
import {uploadUrl, type Board, type BriefSpec, type PreviewStatus} from '../../lib/brief';
import {useBriefText} from '../../lib/briefText';
import {call, decide, startReview, type NewComment} from '../../lib/studio';
import {LoadingBlock} from '../platform/Loading';

interface BriefSubmission {
  id: string; session_id: string; sector: 'real_estate'; version: number; status: string; submitted_at: string;
  brief: BriefSpec; board: Board; decision: {decision: string; reason: string; by: string; at: string} | null;
  comments: {id: number; target_type: string; target_id: string; text: string; by: string; at: string}[];
}
const errorText = (e: unknown) => (e instanceof ApiError ? e.detail : e instanceof Error ? e.message : String(e));

function Upload({sub, uid, name}: {sub: string; uid: string; name: string}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url = '';
    uploadUrl(`/company/submissions/${sub}/uploads/${uid}`).then(u => { url = u; setSrc(u); }).catch(() => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [sub, uid]);
  return <li className="mk-thumb">{src ? <a href={src} target="_blank" rel="noreferrer">{name.toLowerCase().endsWith('.pdf') ? <Icon name="doc" size={28} /> : <img src={src} alt={name} />}</a> : <Icon name="doc" size={28} />}<small dir="auto">{name}</small></li>;
}

export default function OfficeReview({id, onChanged}: {id: string; onChanged: () => void}) {
  const {b, lang} = useBriefText();
  const [sub, setSub] = useState<BriefSubmission | null>(null);
  const [failure, setFailure] = useState('');
  const [choice, setChoice] = useState<'approve' | 'request_changes' | 'decline'>('approve');
  const [reason, setReason] = useState('');
  const [comments, setComments] = useState<NewComment[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSub(null); setFailure(''); setComments([]); setReason(''); setChoice('approve');
    call<BriefSubmission>(`/company/submissions/${id}`)
      .then(s => (s.status === 'submitted' ? startReview(id) as unknown as Promise<BriefSubmission> : s))
      .then(s => { setSub(s); onChanged(); }).catch(e => setFailure(errorText(e)));
  }, [id, onChanged]);

  if (!sub) return failure ? <p className="mk-card mk-error" role="alert">{failure}</p> : <LoadingBlock lines={4} block={220} />;
  const open = sub.status === 'in_review' || sub.status === 'submitted';
  const pin = (type: 'floor' | 'space' | 'block', tid: string) => {
    if (!open) return;
    setChoice('request_changes');
    setComments(cs => [...cs, {target_type: type, target_id: tid, text: ''}]);
  };
  const nameOf = (type: string, tid: string) => {
    if (type === 'floor') return b.floors[tid] ?? tid;
    if (type === 'block') { const k = sub.board.preview.blocks.find(x => x.id === tid); return k ? `${b.floors[k.floor]} · ${b.zones[k.zone]}` : tid; }
    if (type === 'space') { const s = sub.board.floors.flatMap(f => f.spaces).find(x => x.id === tid); return s ? (lang === 'ar' ? s.label_ar : s.label_en || s.label_ar) : tid; }
    return b.general;
  };
  const status: PreviewStatus = sub.status === 'approved' && sub.decision
    ? {status: 'approved', stamp: {office: '', at: sub.decision.at, version: sub.version, by: sub.decision.by}}
    : {status: open ? 'sent' : 'draft', stamp: null};
  const office = sub.board.flags.filter(f => f.level === 'office');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setFailure('');
    try {
      const s = await decide(id, {decision: choice, reason, comments: comments.filter(c => c.text.trim())});
      setSub(s as unknown as BriefSubmission); onChanged();
    } catch (err) { setFailure(errorText(err)); } finally { setBusy(false); }
  }

  return (
    <div className="mk-review mk-review-villa" data-review={sub.id} data-sector="real_estate">
      <section className="mk-card">
        <h2 className="mk-card-title"><Icon name="building" size={18} /> {b.review}: <bdi>{sub.brief.meta.title}</bdi> <span className="mk-badge"><bdi>v{sub.version}</bdi></span>
          <a className="mk-btn mk-btn-ghost mk-btn-xs mk-no-print" href={`/brief/print?sub=${encodeURIComponent(sub.id)}`} target="_blank" rel="noreferrer"><Icon name="doc" size={14} />{b.print}</a></h2>
        {sub.board.house?.available && sub.board.house_options ? (
          <HouseViewer house={sub.board.house} options={sub.board.house_options} status={status} lockedNote={b.house.officeLook}
            pinnable={open} onPin={sid => pin('space', sid)} pinned={comments.find(c => c.target_type === 'space')?.target_id ?? null} />
        ) : <p className="mk-iso-empty mk-muted">{b.house.empty}</p>}
      </section>
      {office.length > 0 && (
        <section className="mk-card" data-section="amanah">
          <h2 className="mk-card-title">{b.amanah}</h2>
          <ul className="mk-flags">{office.map(f => <li key={f.id} data-level="office">{lang === 'ar' ? f.text_ar : f.text_en}{f.question && <small dir="ltr"> {f.question}</small>}</li>)}</ul>
        </section>
      )}
      <section className="mk-card"><NeedsBoard board={sub.board} spec={sub.brief} pinnable={open} onPin={pin} /></section>
      {sub.brief.uploads.length > 0 && (
        <section className="mk-card"><h2 className="mk-card-title">{b.clientUploads}</h2>
          <ul className="mk-thumbs">{sub.brief.uploads.map(u => <Upload key={u.id} sub={sub.id} uid={u.id} name={u.name} />)}</ul></section>
      )}
      <section className="mk-card" data-section="decision">
        {sub.decision ? (
          <>
            <h2 className="mk-card-title">{b.decisions[sub.decision.decision]}</h2>
            {sub.decision.reason && <p dir="auto">{sub.decision.reason}</p>}
            <ul className="mk-flist">{sub.comments.map(c => <li key={c.id}><strong>{nameOf(c.target_type, c.target_id)}</strong><span dir="auto">{c.text}</span></li>)}</ul>
            <p className="mk-muted">{sub.decision.by} · {new Date(sub.decision.at).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-GB')}</p>
          </>
        ) : (
          <form className="mk-form" onSubmit={submit}>
            <h2 className="mk-card-title"><Icon name="check" size={18} />{lang === 'ar' ? 'قرارك' : 'Your decision'}</h2>
            <div className="mk-segment" role="radiogroup">
              {(['approve', 'request_changes', 'decline'] as const).map(k => (
                <button key={k} type="button" aria-pressed={choice === k} data-choice={k} onClick={() => setChoice(k)}>
                  {k === 'approve' ? b.approveBoth : b.decisions[k]}</button>
              ))}
            </div>
            {choice === 'approve' && <p className="mk-note"><Icon name="check" size={14} />{b.approveNote}</p>}
            {comments.map((c, i) => (
              <label key={i} className="mk-field"><span>{b.pinTo}: <strong>{nameOf(c.target_type, c.target_id)}</strong></span>
                <textarea rows={2} dir="auto" value={c.text} data-comment={i}
                  onChange={e => setComments(cs => cs.map((x, j) => (j === i ? {...x, text: e.target.value} : x)))} /></label>
            ))}
            {choice !== 'approve' && (
              <>
                <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={() => setComments(cs => [...cs, {target_type: 'general', target_id: '', text: ''}])}>+ {b.general}</button>
                <label className="mk-field"><span>{lang === 'ar' ? 'السبب' : 'Reason'}</span><textarea rows={2} dir="auto" value={reason} onChange={e => setReason(e.target.value)} /></label>
              </>
            )}
            <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" data-action="decide" disabled={busy || !open}>{choice === 'approve' ? b.approveBoth : b.decisions[choice]}</button>
            {failure && <p className="mk-login-warn" role="alert">{failure}</p>}
          </form>
        )}
      </section>
    </div>
  );
}
