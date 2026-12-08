'use client';
// The villa questions, one per screen: the slots the brief still misses (the assistant's last `asked`),
// each with a fast input (numbers, common street widths and budgets, a family stepper, two majlis cards).
// The answers become one short message the rule-based intake reads, so nothing new on the backend.
import {useState, type ReactNode} from 'react';
import Icon from '../platform/Icon';
import {Ask, Option, useStageText} from './Stage';
import {useShellLang} from '../../lib/usePlatformLang';

type Slot = 'land_area' | 'land_dims' | 'front_street' | 'side_street' | 'people' | 'majlis' | 'budget';
const KNOWN: Slot[] = ['land_area', 'land_dims', 'front_street', 'side_street', 'people', 'majlis', 'budget'];
const STREETS = [10, 12, 15, 20, 25, 30, 36];
const BUDGETS = [1_000_000, 1_500_000, 2_000_000, 3_000_000, 4_000_000];

interface Answers {area?: string; w?: string; d?: string; front?: string; side?: string; people: number; elderly: boolean; majlis?: 'separate' | 'one'; budget?: string}

const n = (s?: string) => { const v = Number((s ?? '').replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[,،\s]/g, '')); return Number.isFinite(v) && v > 0 ? v : 0; };

/** The answers as one message in the client's language, worded the way the intake reads it. */
export function composeAnswers(slots: Slot[], a: Answers, lang: 'ar' | 'en'): string {
  const ar = lang === 'ar';
  const out: string[] = [];
  for (const s of slots) {
    if (s === 'land_area' && n(a.area)) out.push(ar ? `مساحة الأرض ${n(a.area)} م²${n(a.w) && n(a.d) ? `، ${n(a.w)} في ${n(a.d)}` : ''}.` : `Plot area ${n(a.area)} m²${n(a.w) && n(a.d) ? `, ${n(a.w)} by ${n(a.d)}` : ''}.`);
    if (s === 'land_dims' && n(a.w) && n(a.d)) out.push(ar ? `أطوال الأرض ${n(a.w)} في ${n(a.d)}.` : `Plot ${n(a.w)} by ${n(a.d)}.`);
    if (s === 'front_street' && n(a.front)) out.push(ar ? `عرض الشارع ${n(a.front)} م.` : `Street width ${n(a.front)} m.`);
    if (s === 'side_street' && n(a.side)) out.push(ar ? `الأرض زاوية والشارع الثاني ${n(a.side)} م.` : `Corner plot, the second street ${n(a.side)} m.`);
    if (s === 'people') out.push(ar ? `عددنا ${a.people} أشخاص${a.elderly ? ' وفيه كبار سن' : ''}.` : `We are ${a.people} people${a.elderly ? ', with someone elderly' : ''}.`);
    if (s === 'majlis' && a.majlis) out.push(a.majlis === 'separate' ? (ar ? 'مجلس رجال ومجلس نساء منفصلين.' : 'Separate majlis.') : (ar ? 'مجلس واحد.' : 'One majlis.'));
    if (s === 'budget' && n(a.budget)) out.push(ar ? `الميزانية ${n(a.budget)} ريال.` : `Budget ${n(a.budget)} SAR.`);
  }
  return out.join(' ');
}

function Num({label, value, onChange, unit, onEnter, autoFocus, name}: {
  label: string; value?: string; onChange: (v: string) => void; unit?: string; onEnter?: () => void; autoFocus?: boolean; name: string;
}) {
  return (
    <label className="mk-stage-num">{label}
      <span><input inputMode="decimal" value={value ?? ''} name={name} autoFocus={autoFocus} onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.(); } }} />{unit && <em>{unit}</em>}</span>
    </label>
  );
}

export default function VillaQuestions({asked, busy, onSend, children}: {
  asked: string[]; busy: boolean; onSend: (text: string) => void; children?: ReactNode;
}) {
  const st = useStageText();
  const {lang} = useShellLang();
  const slots = KNOWN.filter(s => asked.includes(s));
  const [i, setI] = useState(0);
  const [a, setA] = useState<Answers>({people: 5, elderly: false});
  const set = (p: Partial<Answers>) => setA(x => ({...x, ...p}));
  if (!slots.length) return null;
  const slot = slots[Math.min(i, slots.length - 1)];
  const last = i >= slots.length - 1;
  const ok: Record<Slot, boolean> = {
    land_area: !!n(a.area), land_dims: !!(n(a.w) && n(a.d)), front_street: !!n(a.front), side_street: !!n(a.side),
    people: a.people > 0, majlis: !!a.majlis, budget: n(a.budget) >= 100_000,
  };
  const finish = (ans = a) => { const text = composeAnswers(slots, ans, lang === 'ar' ? 'ar' : 'en'); if (text) onSend(text); };
  const next = () => { if (!ok[slot]) return; if (last) finish(); else setI(i + 1); };
  const skip = () => { if (last) finish(); else setI(i + 1); };
  const q = st.slots[slot];
  const fmt = (v: number) => v.toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US');

  let body: ReactNode = null;
  if (slot === 'land_area' || slot === 'land_dims') {
    body = (
      <div className="mk-stage-fields">
        {slot === 'land_area' && <Num name="area" label={st.slots.land_area.area} value={a.area} onChange={v => set({area: v})} unit="م²" onEnter={next} autoFocus />}
        <Num name="w" label={st.slots.land_dims.w} value={a.w} onChange={v => set({w: v})} onEnter={next} autoFocus={slot === 'land_dims'} />
        <Num name="d" label={st.slots.land_dims.d} value={a.d} onChange={v => set({d: v})} onEnter={next} />
      </div>
    );
  } else if (slot === 'front_street' || slot === 'side_street') {
    const key = slot === 'front_street' ? 'front' : 'side';
    body = (
      <>
        <div className="mk-stage-chips" role="group">{STREETS.map(w => (
          <button key={w} type="button" className="mk-stage-chip" aria-pressed={n(a[key]) === w} data-width={w}
            onClick={() => set({[key]: String(w)})}><bdi>{w}</bdi> {lang === 'ar' ? 'م' : 'm'}</button>))}</div>
        <div className="mk-stage-fields"><Num name={key} label={q.hint} value={a[key]} onChange={v => set({[key]: v})} unit={lang === 'ar' ? 'م' : 'm'} onEnter={next} /></div>
      </>
    );
  } else if (slot === 'people') {
    body = (
      <>
        <div className="mk-stage-stepper">
          <button type="button" aria-label="-" disabled={a.people <= 1} onClick={() => set({people: a.people - 1})}>−</button>
          <output aria-live="polite" data-people={a.people}>{a.people}</output>
          <button type="button" aria-label="+" disabled={a.people >= 30} onClick={() => set({people: a.people + 1})}>+</button>
        </div>
        <label className="mk-stage-toggle"><input type="checkbox" checked={a.elderly} onChange={e => set({elderly: e.target.checked})} data-action="elderly" />{st.slots.people.elderly}</label>
      </>
    );
  } else if (slot === 'majlis') {
    const pick = (m: 'separate' | 'one') => { const ans = {...a, majlis: m}; setA(ans); if (last) finish(ans); else setI(i + 1); };
    body = (
      <div className="mk-stage-options">
        <Option title={st.slots.majlis.two} on={a.majlis === 'separate'} busy={busy} onClick={() => pick('separate')} data-majlis="separate" />
        <Option title={st.slots.majlis.one} on={a.majlis === 'one'} busy={busy} onClick={() => pick('one')} data-majlis="one" />
      </div>
    );
  } else if (slot === 'budget') {
    body = (
      <>
        <div className="mk-stage-chips" role="group">{BUDGETS.map(v => (
          <button key={v} type="button" className="mk-stage-chip" aria-pressed={n(a.budget) === v} data-budget={v}
            onClick={() => set({budget: String(v)})}><bdi>{fmt(v)}</bdi></button>))}</div>
        <div className="mk-stage-fields"><Num name="budget" label={st.slots.budget.other} value={a.budget} onChange={v => set({budget: v})} unit={lang === 'ar' ? 'ريال' : 'SAR'} onEnter={next} /></div>
      </>
    );
  }

  return (
    <Ask key={slot} kicker={st.question.kicker(i + 1, slots.length)} title={q.q} body={slot === 'majlis' || slot === 'people' ? q.hint : undefined}
      progress={{at: i, of: slots.length}} foot={last ? st.question.after : undefined}>
      <div data-section="question" data-slot={slot} className="mk-stage-ask-main">{body}</div>
      {slot !== 'majlis' && (
        <div className="mk-stage-nav">
          {i > 0 && <button type="button" className="mk-stage-cta mk-stage-cta-ghost" onClick={() => setI(i - 1)} disabled={busy}>{st.question.back}</button>}
          <button type="button" className="mk-stage-cta" data-action={last ? 'finish-questions' : 'next-question'} disabled={busy || !ok[slot]} onClick={next}>
            {last ? st.question.finish : st.question.next}<Icon name="arrow" size={18} /></button>
          <span className="mk-spacer" />
          <button type="button" className="mk-stage-link" onClick={skip} disabled={busy}>{st.question.skip}</button>
        </div>
      )}
      {slot === 'majlis' && i > 0 && <div className="mk-stage-nav"><button type="button" className="mk-stage-cta mk-stage-cta-ghost" onClick={() => setI(i - 1)}>{st.question.back}</button></div>}
      {children}
    </Ask>
  );
}
