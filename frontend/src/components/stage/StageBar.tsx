'use client';
// The middle of the stage top bar: the project's name, its company, and the steps as dots (the current
// step named). A page renders it anywhere; it shows up in the shell's top bar (a portal).
import {useEffect, useState, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {GUIDE_TEXT, stageOf} from '../../lib/guideText';
import type {Sector} from '../../lib/studio';
import {useShellLang} from '../../lib/usePlatformLang';

export function StageSlot({children}: {children: ReactNode}) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => { setEl(document.getElementById('mk-stage-slot')); }, []);
  return el ? createPortal(children, el) : null;
}

export function StageSteps({sector, state}: {sector: Sector; state: string}) {
  const {lang} = useShellLang();
  const steps = GUIDE_TEXT[lang].steps[sector];
  const at = stageOf(sector, state);
  const now = Math.min(Math.max(at, 0), steps.length - 1);
  return (
    <ol className="mk-stage-steps" data-section="next-step" aria-label={steps[now]}>
      {steps.map((s, i) => {
        const status = at >= steps.length || i < now ? 'done' : i === now ? 'now' : 'next';
        return (
          <li key={s} data-status={status} title={s}>
            <span className="mk-stage-dot" aria-hidden="true" />
            {status === 'now' && <span className="mk-guide-label">{s}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export default function StageBar({name, company, sector, state, actions}: {
  name: string; company?: string | null; sector?: Sector; state?: string; actions?: ReactNode;
}) {
  return (
    <StageSlot>
      <div className="mk-stage-crumb"><b><bdi>{name}</bdi></b>{company && <small><bdi>{company}</bdi></small>}</div>
      {sector && state && <StageSteps sector={sector} state={state} />}
      {actions && <div className="mk-stage-bar-actions">{actions}</div>}
    </StageSlot>
  );
}
