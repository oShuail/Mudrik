'use client';
// What the client needs next to the prototype, at a glance: budget fit, the preliminary estimate, the
// features with what the studio can do for each, and the assumptions. Read-only: it shows the same scope
// report as the proposal page (GET /sessions/{id}/scope) and changes nothing.
import {useEffect, useState} from 'react';
import type {AppSpec} from '../../lib/contracts';
import {byImportance, featureName} from '../../lib/features';
import {fitTone, getScope, num, type ScopeReport} from '../../lib/scope';
import {useShellLang} from '../../lib/usePlatformLang';
import Icon from './Icon';

export default function ProjectSummary({sessionId, spec, version}: {sessionId: string; spec: AppSpec; version: number | null}) {
  const {f, lang} = useShellLang();
  const r = f.proposal, L = f.labels;
  const [scope, setScope] = useState<ScopeReport | null>(null);

  useEffect(() => {
    let live = true;
    getScope(sessionId).then(s => { if (live) setScope(s); }).catch(() => { if (live) setScope(null); });
    return () => { live = false; };
  }, [sessionId, version]);

  const feasibility = new Map(scope?.feasibility.map(x => [x.feature_id, x]) ?? []);
  const features = byImportance(spec.features.filter(x => (x.status ?? 'included') !== 'excluded'));
  const c = spec.constraints ?? {};
  const budget = c.budget_sar_max
    ? `${c.budget_sar_min ? num(c.budget_sar_min, lang) + '–' : ''}${num(c.budget_sar_max, lang)} ${r.sar}` : r.notSet;

  return (
    <div className="mk-summary" data-section="project-summary">
      <section className="mk-card mk-summary-budget">
        <div className="mk-summary-head">
          <h2>{r.budget}</h2>
          {scope && <span className={`mk-badge mk-badge-${fitTone(scope.budget_fit)}`}>{L.fit[scope.budget_fit] ?? scope.budget_fit}</span>}
        </div>
        <p className="mk-summary-big"><bdi>{budget}</bdi></p>
        {scope && (
          <p className="mk-muted">{r.estimate}: <bdi>{num(scope.estimate.sar_min, lang)}–{num(scope.estimate.sar_max, lang)}</bdi> {r.sar}</p>
        )}
        <p className="mk-note"><Icon name="gauge" size={14} />{r.estimateNote}</p>
      </section>

      <section className="mk-card">
        <div className="mk-summary-head">
          <h2>{r.features}</h2>
          <span className="mk-muted"><bdi>{features.length}</bdi> · {r.screens} <bdi>{spec.screens.length}</bdi></span>
        </div>
        <ul className="mk-summary-list">
          {features.map(x => {
            const fe = feasibility.get(x.id);
            return (
              <li key={x.id}>
                <bdi>{featureName(x)}</bdi>
                {fe ? <span className={`mk-summary-tag mk-tone-${fitTone(fe.status)}`} title={fe.reason}>{L.feasibility[fe.status] ?? fe.status}</span>
                  : x.status === 'needs_review' ? <span className="mk-summary-tag mk-tone-review">{r.review}</span> : null}
              </li>
            );
          })}
        </ul>
      </section>

      {!!spec.assumptions?.length && (
        <section className="mk-card mk-summary-assume">
          <h2>{r.assumptions}</h2>
          <ul className="mk-bullets">{spec.assumptions.map(a => <li key={a}><bdi>{a}</bdi></li>)}</ul>
        </section>
      )}
    </div>
  );
}
