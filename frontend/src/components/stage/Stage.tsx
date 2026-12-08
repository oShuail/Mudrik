'use client';
// Shared parts of the client stage: the dock under the preview (the assistant's last line, quick
// chips, the message box and the one next step), the full-chat drawer, the one-question screen and
// the estimate card.
import {useEffect, useState, type FormEvent, type ReactNode} from 'react';
import Icon from '../platform/Icon';
import {Spinner} from '../platform/Loading';
import {fitTone, getScope, num, type ScopeReport} from '../../lib/scope';
import {STAGE_TEXT} from '../../lib/stageText';
import {useShellLang} from '../../lib/usePlatformLang';

export function useStageText() {
  const {lang} = useShellLang();
  return STAGE_TEXT[lang];
}

export function AiLine({text, busy, children}: {text?: string; busy?: boolean; children?: ReactNode}) {
  if (!text && !busy && !children) return null;
  return (
    <div className="mk-stage-ai" aria-live="polite">
      <span className="mk-stage-ai-mark" aria-hidden="true"><Icon name="spark" size={14} /></span>
      <div className="mk-stage-ai-body">
        {busy ? <span className="mk-stage-dots" aria-label="…"><i /><i /><i /></span> : text && <p dir="auto">{text}</p>}
        {children}
      </div>
    </div>
  );
}

export function Composer({value, onChange, onSend, placeholder, busy, multiline, action, attach}: {
  value: string; onChange: (v: string) => void; onSend: () => void; placeholder: string; busy?: boolean;
  multiline?: boolean; action: string; attach?: ReactNode;
}) {
  const st = useStageText();
  const submit = (e: FormEvent) => { e.preventDefault(); if (!busy && value.trim()) onSend(); };
  return (
    <form className="mk-composer mk-stage-composer" onSubmit={submit}>
      {multiline ? (
        <textarea value={value} onChange={e => onChange(e.target.value)} dir="auto" rows={1} placeholder={placeholder} aria-label={placeholder}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!busy && value.trim()) onSend(); } }} />
      ) : (
        <input value={value} onChange={e => onChange(e.target.value)} dir="auto" placeholder={placeholder} aria-label={placeholder}
          data-section="chat-input" />
      )}
      {attach}
      <button type="submit" className="mk-stage-send" data-action={action} disabled={busy || !value.trim()} aria-label={st.send}>
        {busy ? <Spinner size={18} /> : <Icon name="send" size={19} />}<span className="mk-sr">{st.send}</span>
      </button>
    </form>
  );
}

export function Chips({items, onPick, busy}: {items: string[]; onPick: (t: string) => void; busy?: boolean}) {
  return (
    <div className="mk-stage-chips">
      {items.map(c => <button key={c} type="button" className="mk-stage-chip" disabled={busy} onClick={() => onPick(c)}>{c}</button>)}
    </div>
  );
}

export function Dock({children}: {children: ReactNode}) {
  return <div className="mk-stage-dock">{children}</div>;
}

export function Drawer({open, onClose, title, children}: {open: boolean; onClose: () => void; title: string; children: ReactNode}) {
  const st = useStageText();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <>
      <div className="mk-stage-scrim" data-open={open} onClick={onClose} aria-hidden="true" />
      <aside className="mk-stage-drawer" data-open={open} aria-hidden={!open} aria-label={title}>
        <div className="mk-stage-drawer-head"><b>{title}</b>
          <button type="button" className="mk-stage-icon" onClick={onClose} aria-label={st.closeChat}><Icon name="close" size={18} /></button></div>
        <div className="mk-stage-drawer-body">{children}</div>
      </aside>
    </>
  );
}

/** One thing per screen: a small label, a big question, then the ways to answer. */
export function Ask({kicker, title, body, children, foot, progress}: {
  kicker: string; title: string; body?: string; children?: ReactNode; foot?: ReactNode; progress?: {at: number; of: number};
}) {
  return (
    <section className="mk-stage-ask" data-section="ask">
      {progress && <div className="mk-stage-ask-bar" aria-hidden="true">{Array.from({length: progress.of}, (_, i) => (
        <span key={i} data-status={i < progress.at ? 'done' : i === progress.at ? 'now' : 'next'} />))}</div>}
      <span className="mk-stage-kicker">{kicker}</span>
      <h1 className="mk-stage-ask-title" dir="auto">{title}</h1>
      {body && <p className="mk-stage-ask-body">{body}</p>}
      <div className="mk-stage-ask-main">{children}</div>
      {foot && <p className="mk-stage-ask-foot"><Icon name="spark" size={15} />{foot}</p>}
    </section>
  );
}

export function Option({title, sub, on, onClick, busy, ...rest}: {
  title: ReactNode; sub?: ReactNode; on?: boolean; onClick: () => void; busy?: boolean; [k: `data-${string}`]: string | undefined;
}) {
  return (
    <button type="button" className="mk-stage-option" aria-pressed={!!on} disabled={busy} onClick={onClick} {...rest}>
      <span><b>{title}</b>{sub && <small>{sub}</small>}</span>
      <span className="mk-stage-option-check" aria-hidden="true"><Icon name="check" size={18} /></span>
    </button>
  );
}

/** The app's estimate and budget fit, from the same scope report as the proposal. */
export function Estimate({sessionId, version}: {sessionId: string; version: number | null}) {
  const {f, lang} = useShellLang();
  const st = useStageText();
  const [scope, setScope] = useState<ScopeReport | null>(null);
  useEffect(() => {
    let live = true;
    getScope(sessionId).then(s => { if (live) setScope(s); }).catch(() => { if (live) setScope(null); });
    return () => { live = false; };
  }, [sessionId, version]);
  if (!scope) return null;
  return (
    <div className="mk-stage-card mk-stage-estimate" data-section="estimate">
      <small>{st.estimate}</small>
      <b className="mk-stage-big"><bdi>{num(scope.estimate.sar_min, lang)}–{num(scope.estimate.sar_max, lang)}</bdi> <small>{f.proposal.sar}</small></b>
      <span className={`mk-stage-fit mk-tone-${fitTone(scope.budget_fit)}`}>{f.labels.fit[scope.budget_fit] ?? scope.budget_fit}</span>
    </div>
  );
}
