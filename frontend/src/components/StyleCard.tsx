'use client';
// "I don't like it" (4.2): the direction the client picked is already on the phone; this card names it, shows
// what changes, and applies it (a new version, Undo works) or puts the old look back.
import {useState} from 'react';
import {decide, type Pending, type SessionView, type ThemeDetails} from '../lib/api';
import Icon from './platform/Icon';
import {Spinner} from './platform/Loading';

type Lang = 'ar' | 'en';
const T = {
  ar: {title: 'شكل جديد على الجوال', keep: 'اعتمد هذا الشكل', back: 'رجّع الشكل السابق', note: 'تشوفه الحين على الجوال. ما يتطبق إلا لما تعتمده، وتقدر تتراجع بعدها.',
       preset: 'اتجاه جاهز صممه فريق مُدرك', learned: 'من أنماط تطبيقات حقيقية', applied: 'اعتمدنا الشكل الجديد.', cancelled: 'رجع الشكل السابق.',
       keys: {primary: 'اللون الأساسي', background: 'الخلفية', mode: 'الوضع', font: 'الخط', radius: 'الاستدارة', density: 'الكثافة', nav: 'التنقل'} as Record<string, string>,
       values: {light: 'فاتح', dark: 'داكن', default: 'عادي', rounded: 'دائري', serif: 'كلاسيكي', comfortable: 'مريحة', compact: 'مضغوطة',
                bottom_tabs: 'تبويبات تحت', top_tabs: 'تبويبات فوق', none: 'بدون شريط'} as Record<string, string>},
  en: {title: 'A new look on the phone', keep: 'Keep this look', back: 'Put the old look back', note: 'The phone shows it now. Nothing changes until you keep it, and Undo works after.',
       preset: 'A ready-made direction by the Mudrik team', learned: 'From patterns in real apps', applied: 'The new look is applied.', cancelled: 'The previous look is back.',
       keys: {primary: 'Main colour', background: 'Background', mode: 'Mode', font: 'Font', radius: 'Corners', density: 'Density', nav: 'Navigation'} as Record<string, string>,
       values: {light: 'light', dark: 'dark', default: 'standard', rounded: 'rounded', serif: 'serif', comfortable: 'roomy', compact: 'compact',
                bottom_tabs: 'tabs at the bottom', top_tabs: 'tabs at the top', none: 'no tab bar'} as Record<string, string>},
};

export default function StyleCard({sessionId, version, pending, lang, onChange, onNote}: {
  sessionId: string; version: number; pending: Pending & {details: ThemeDetails}; lang: Lang;
  onChange: (v: SessionView, note: string) => void; onNote: (s: string) => void;
}) {
  const t = T[lang];
  const [busy, setBusy] = useState<'confirm' | 'cancel' | null>(null);
  const d = pending.details;
  const changed = Object.entries(d.changed ?? d.theme);
  const act = async (action: 'confirm' | 'cancel') => {
    setBusy(action);
    try { onChange(await decide(sessionId, pending, version, action), action === 'confirm' ? t.applied : t.cancelled); }
    catch (e) { onNote(e instanceof Error ? e.message : String(e)); setBusy(null); }
  };
  const title = d.direction ? (lang === 'ar' ? d.direction.title_ar : d.direction.title_en) : t.title;
  return (
    <section className="mk-card mk-style-card" data-section="style-card" aria-live="polite">
      <p className="mk-label"><Icon name="spark" size={14} />{t.title}</p>
      <h3><bdi>{title}</bdi></h3>
      {d.direction && <small className="mk-muted">{d.direction.source === 'learned' ? t.learned : t.preset}</small>}
      <ul className="mk-style-changes">
        {changed.map(([k, v]) => (
          <li key={k}>
            <span className="mk-muted">{t.keys[k] ?? k}</span>
            {typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v)
              ? <span className="mk-swatch" style={{background: v}} title={v} aria-label={v} />
              : <strong>{t.values[String(v)] ?? (k === 'radius' ? `${v}px` : String(v))}</strong>}
          </li>
        ))}
      </ul>
      <p className="mk-muted">{t.note}</p>
      <div className="mk-submit-actions">
        <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="style-confirm" disabled={!!busy} onClick={() => void act('confirm')}>
          {busy === 'confirm' ? <Spinner size={16} /> : <Icon name="check" size={16} />}{t.keep}</button>
        <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="style-cancel" disabled={!!busy} onClick={() => void act('cancel')}>
          {busy === 'cancel' ? <Spinner size={16} /> : <Icon name="close" size={16} />}{t.back}</button>
      </div>
    </section>
  );
}
