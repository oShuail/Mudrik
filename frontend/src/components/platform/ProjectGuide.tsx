'use client';
// The bar at the top of every client page of a project: where the project is (the steps) and the one
// thing to do next, with its button. It only reads the project's state; the page decides what the
// button does (open a page or scroll to the card that does it).
import {GUIDE_TEXT, nextFor, stageOf, type Sector} from '../../lib/guideText';
import {useShellLang} from '../../lib/usePlatformLang';
import Icon from './Icon';

const TONE_ICON = {go: 'arrow', wait: 'history', done: 'check', stop: 'close'} as const;

export default function ProjectGuide({sector, state, href, onAction}: {
  sector: Sector; state: string; href?: string; onAction?: () => void;
}) {
  const {lang} = useShellLang();
  const g = GUIDE_TEXT[lang];
  const steps = g.steps[sector];
  const at = stageOf(sector, state);
  const next = nextFor(lang, sector, state);
  const tone = next.tone ?? 'go';
  const cta = next.cta && (href || onAction) ? next.cta : null;
  return (
    <section className="mk-guide" data-tone={tone} data-section="next-step" aria-label={g.next}>
      <ol className="mk-guide-steps" style={{['--n' as string]: steps.length}}>
        {steps.map((s, i) => {
          const status = at < 0 ? 'next' : i < at ? 'done' : i === at ? 'now' : 'next';
          return (
            <li key={s} data-status={status} aria-current={status === 'now' ? 'step' : undefined}>
              <span className="mk-guide-dot">{status === 'done' ? <Icon name="check" size={12} /> : i + 1}</span>
              <span className="mk-guide-label">{s}</span>
            </li>
          );
        })}
      </ol>
      <div className="mk-guide-next">
        <span className="mk-guide-icon"><Icon name={TONE_ICON[tone]} size={20} /></span>
        <div className="mk-guide-text">
          <small>{g.next}</small>
          <strong>{next.title}</strong>
          {next.body && <p>{next.body}</p>}
        </div>
        {cta && (href
          ? <a className="mk-btn mk-btn-primary mk-btn-sm" href={href} data-action="next-step">{cta}<Icon name="arrow" size={16} /></a>
          : <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="next-step" onClick={onAction}>{cta}<Icon name="arrow" size={16} /></button>)}
      </div>
    </section>
  );
}
