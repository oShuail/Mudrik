'use client';
// Setup checklist at the top of a company's dashboard (the Shopify "setup guide" pattern): what is
// done, what is left, and one button per step that opens the settings section that does it.
import {useState} from 'react';
import Icon from './Icon';
import {GUIDE_TEXT} from '../../lib/guideText';
import {useShellLang} from '../../lib/usePlatformLang';

export interface SetupStep {key: string; title: string; body: string; done: boolean; target: string}

export default function SetupGuide({steps, onOpen}: {steps: SetupStep[]; onOpen: (target: string) => void}) {
  const {lang} = useShellLang();
  const g = GUIDE_TEXT[lang].setup;
  const done = steps.filter(s => s.done).length;
  const [shown, setShown] = useState(true);
  const first = steps.find(s => !s.done)?.key;
  if (done === steps.length) return null;
  return (
    <section className="mk-card mk-setup" data-section="setup-guide">
      <div className="mk-setup-head">
        <div>
          <h2>{g.title}</h2>
          <p className="mk-muted">{g.progress(done, steps.length)}</p>
        </div>
        <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" aria-expanded={shown} onClick={() => setShown(s => !s)}>{shown ? g.hide : g.show}</button>
      </div>
      <div className="mk-setup-bar" aria-hidden="true"><i style={{inlineSize: `${(done / steps.length) * 100}%`}} /></div>
      {shown && (
        <ol className="mk-setup-steps">
          {steps.map(s => (
            <li key={s.key} data-done={s.done} data-first={s.key === first || undefined}>
              <span className="mk-setup-dot">{s.done ? <Icon name="check" size={14} /> : null}</span>
              <span className="mk-setup-text"><strong>{s.title}</strong><small>{s.body}</small></span>
              <button type="button" className={`mk-btn mk-btn-xs ${s.key === first ? 'mk-btn-primary' : 'mk-btn-ghost'}`}
                onClick={() => onOpen(s.target)}>{s.done ? g.edit : g.open}</button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
