'use client';
// Project progress tracker: the six stages of the landing page, with the current one taken from the
// session state (backend/state_machine.py). Nothing here moves a project: it only reads its state.
import Icon from './Icon';
import {useShellLang} from '../../lib/usePlatformLang';

const STAGE: Record<string, number> = {
  intake: 0, clarifying: 1, generating: 2, editing: 3, impact_confirm: 3, diagnosing: 3, changes_requested: 3,
  ready: 4, submitted: 5, in_review: 5, approved: 6,
};

export default function ProjectJourney({state, compact = false}: {state: string; compact?: boolean}) {
  const {t, f} = useShellLang();
  const closed = state === 'declined' || state === 'withdrawn';
  const at = STAGE[state] ?? 0;
  return (
    <section className={`mk-card mk-track${compact ? ' mk-track-compact' : ''}`} aria-label={f.journey.title}>
      <div className="mk-track-head">
        <h2 className={compact ? 'mk-sr' : 'mk-card-title'}>{f.journey.title}</h2>
        {closed && <span className="mk-badge mk-badge-closed">{f.journey.closed}</span>}
      </div>
      <ol>
        {t.steps.map((step, i) => {
          const status = closed ? 'next' : i < at ? 'done' : i === at ? 'now' : 'next';
          return (
            <li key={step.title} data-status={status} aria-current={status === 'now' ? 'step' : undefined}>
              <span className="mk-track-dot">{status === 'done' ? <Icon name="check" size={14} /> : i + 1}</span>
              <span className="mk-track-text">
                <strong>{step.title}</strong>
                <small>{f.journey[status]}</small>
              </span>
            </li>
          );
        })}
      </ol>
      {state === 'changes_requested' && <p className="mk-note"><Icon name="history" size={14} />{f.journey.changes}</p>}
    </section>
  );
}
