// The cost of a big change, before it is applied (or the look taken from reference screenshots):
// what is added or removed, the extra time and the new estimate, then apply, cancel or a cheaper option.
import {useState} from 'react';
import {cheaper, decide, type Pending, type SessionView} from '../lib/api';
import {GUIDE_TEXT} from '../lib/guideText';
import {usePanelText} from '../lib/usePlatformLang';
import {fitTone} from '../lib/scope';

export default function ImpactCard({sessionId, version, pending, onChange, onNote}: {
  sessionId:string; version:number; pending:Pending; onChange:(v:SessionView,n:string)=>void; onNote:(s:string)=>void
}) {
  const {f, lang} = usePanelText();
  const t = GUIDE_TEXT[lang].impact;
  const [options,setOptions] = useState<Awaited<ReturnType<typeof cheaper>>>();
  const [busy,setBusy] = useState(false);
  async function act(action:'confirm'|'cancel'|'cheaper') {
    setBusy(true);
    try {
      if (action === 'cheaper') setOptions(await cheaper(sessionId,pending,version));
      else onChange(await decide(sessionId,pending,version,action), action === 'confirm' ? t.applied : t.cancelled);
    } catch(e) { onNote(String(e)); } finally { setBusy(false); }
  }
  const num = (n: number) => Math.round(n).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB');
  return (
    <section className="mk-card mk-impact-card" data-section="impact-card" data-kind={pending.kind}>
      <h2 className="mk-card-title">{pending.kind === 'impact' ? t.scope : t.theme}</h2>
      {pending.kind === 'impact' ? (() => {
        const d = pending.details;
        return (
          <>
            <ul className="mk-impact-rows">
              {(['added_features','removed_features','changed_features','added_screens','removed_screens','changed_screens'] as const).map(k =>
                d[k].length > 0 && (
                  <li key={k} data-kind={k.split('_')[0]}><span>{t.rows[k]}</span>
                    <span className="mk-impact-tags">{d[k].map(x => <bdi key={x}>{x.replace(/^f_/, '').replace(/_/g, ' ')}</bdi>)}</span></li>
                ))}
            </ul>
            <dl className="mk-impact-nums">
              <div><dt>{t.hours}</dt><dd><bdi>+{num(d.effort_change.hours_min)}–{num(d.effort_change.hours_max)}</bdi> {t.hoursUnit}</dd></div>
              <div><dt>{t.cost}</dt><dd><bdi>{num(d.estimate.sar_min)}–{num(d.estimate.sar_max)}</bdi> {t.sar}
                <span className={`mk-badge mk-badge-${fitTone(d.budget_fit)}`}>{f.labels.fit[d.budget_fit] ?? d.budget_fit}</span></dd></div>
            </dl>
            {d.estimate.unpriced.length > 0 && <p className="mk-muted">{t.unpriced}: <bdi>{d.estimate.unpriced.join('، ')}</bdi></p>}
            {options && (
              <ol className="mk-impact-options">
                {[options.original, options.best_within_budget, options.leanest_mvp].map((o, i) => o && (
                  <li key={i}><strong>{t.options[i]}</strong><span>{t.upTo} <bdi>{num(o.cost_max_sar)}</bdi> {t.sar}</span>
                    <small>{t.dropped}: <bdi>{o.dropped_ids.join('، ') || t.none}</bdi></small></li>
                ))}
              </ol>
            )}
          </>
        );
      })() : (
        <>
          <p className="mk-impact-theme">{Object.entries(pending.details.theme).map(([k, v]) => (
            <span key={k}>{typeof v === 'string' && v.startsWith('#') && <i style={{background: v}} />}<bdi>{k}: {String(v)}</bdi></span>))}</p>
          {pending.details.detections?.map(d => <p key={d.image} className="mk-muted">{t.shot} {d.image} · <bdi>{d.components ? Array.from(new Set(d.components.map(c => c.label))).join('، ') || t.noComponents : t.detector}</bdi></p>)}
          {pending.details.warnings?.map(w => <p key={w} className="mk-note"><bdi>{w}</bdi></p>)}
        </>
      )}
      <div className="mk-impact-actions">
        <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="impact-confirm" disabled={busy} onClick={() => act('confirm')}>{t.confirm}</button>
        <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="impact-cancel" disabled={busy} onClick={() => act('cancel')}>{t.cancel}</button>
        {pending.kind === 'impact' && !options && <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" disabled={busy} onClick={() => act('cheaper')}>{t.cheaper}</button>}
      </div>
    </section>
  );
}
