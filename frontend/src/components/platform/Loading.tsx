'use client';
// Loading states, so a wait never looks like a freeze: a spinner, typing dots, skeleton lines, a centred
// block with a label, and the thin bar at the top of the shell that runs while any API request is out.
import {useContext, useEffect, useState} from 'react';
import {onBusy} from '../../lib/busy';
import {ShellLangContext} from '../../lib/usePlatformLang';

export function Spinner({size = 18, label}: {size?: number; label?: string}) {
  return (
    <span className="mk-spinner" style={{width: size, height: size}} role={label ? 'status' : undefined} aria-label={label}>
      <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="9.5" /><path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5" /></svg>
    </span>
  );
}

export function Dots({label}: {label?: string}) {
  return <span className="mk-dots" role="status" aria-label={label}><i /><i /><i /></span>;
}

export function Skeleton({lines = 3, block}: {lines?: number; block?: number}) {
  return (
    <div className="mk-skeleton" aria-hidden>
      {block ? <span className="mk-skel-block" style={{height: block}} /> : null}
      {Array.from({length: lines}, (_, i) => <span key={i} className="mk-skel-line" style={{width: `${92 - ((i * 17) % 40)}%`}} />)}
    </div>
  );
}

/** A page or card that is still loading: spinner, a short label, and skeleton lines under it. */
export function LoadingBlock({label, lines = 3, block}: {label?: string; lines?: number; block?: number}) {
  const lang = useContext(ShellLangContext)?.lang ?? (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'ar');
  label ??= lang === 'ar' ? 'لحظة، نحمّل…' : 'Loading…';
  return (
    <div className="mk-loading" role="status" aria-live="polite">
      <p className="mk-loading-label"><Spinner size={20} />{label}</p>
      <Skeleton lines={lines} block={block} />
    </div>
  );
}

/** The bar under the top edge of the shell. It waits 150 ms before showing so quick requests don't flash. */
export function TopProgress() {
  const [n, setN] = useState(0);
  const [shown, setShown] = useState(false);
  useEffect(() => onBusy(setN), []);
  useEffect(() => {
    if (n > 0) { const t = setTimeout(() => setShown(true), 150); return () => clearTimeout(t); }
    setShown(false);
    return undefined;
  }, [n]);
  return <div className="mk-progress" data-active={shown || undefined} aria-hidden><i /></div>;
}
