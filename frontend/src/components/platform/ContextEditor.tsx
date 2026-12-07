'use client';
// What a studio can and cannot build, in its own words. The backend adds it to the AI chat's prompt for
// this studio's projects (spec_builder.studio_context_block), so the assistant suggests what the studio
// builds and tells the client what it does not build. Company admins edit it on /company; Mudrik admins
// can correct it on /admin. Reviewers see it read-only.
import {useEffect, useState, type FormEvent} from 'react';
import Icon from './Icon';
import type {StudioContext} from '../../lib/studio';
import {useShellLang} from '../../lib/usePlatformLang';

const lines = (text: string) => text.split('\n').map(x => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);

export default function ContextEditor({value, editable, onSave, title, note}: {
  value: StudioContext; editable: boolean; onSave: (v: StudioContext) => Promise<unknown>; title?: string; note?: string;
}) {
  const {a} = useShellLang();
  const x = a.ctx;
  const [form, setForm] = useState({summary: '', can: '', cannot: '', notes: ''});
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setForm({summary: value.summary, can: value.can_do.join('\n'), cannot: value.cannot_do.join('\n'), notes: value.notes});
  }, [value]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      await onSave({summary: form.summary.trim(), can_do: lines(form.can), cannot_do: lines(form.cannot), notes: form.notes.trim()});
      setMsg({ok: true, text: a.saved});
    } catch (err) { setMsg({ok: false, text: err instanceof Error ? err.message : String(err)}); }
    finally { setBusy(false); }
  };
  const empty = !value.summary && !value.can_do.length && !value.cannot_do.length && !value.notes;

  return (
    <section className="mk-card mk-ctx" data-section="ai-context">
      <h2 className="mk-card-title"><Icon name="spark" size={18} /> {title ?? x.title}</h2>
      <p className="mk-muted">{note ?? x.body}</p>
      {!editable ? (
        empty ? <p className="mk-note"><Icon name="layers" size={14} />{x.empty}</p> : (
          <dl className="mk-facts">
            {value.summary && <div><dt>{x.summary}</dt><dd><bdi>{value.summary}</bdi></dd></div>}
            {!!value.can_do.length && <div><dt>{x.canDo}</dt><dd><ul>{value.can_do.map(i => <li key={i}><bdi>{i}</bdi></li>)}</ul></dd></div>}
            {!!value.cannot_do.length && <div><dt>{x.cannotDo}</dt><dd><ul>{value.cannot_do.map(i => <li key={i}><bdi>{i}</bdi></li>)}</ul></dd></div>}
            {value.notes && <div><dt>{x.notes}</dt><dd><bdi>{value.notes}</bdi></dd></div>}
          </dl>
        )
      ) : (
        <form className="mk-form" onSubmit={save}>
          <label className="mk-field"><span>{x.summary}</span>
            <textarea name="summary" rows={3} maxLength={2000} dir="auto" placeholder={x.summaryPh} value={form.summary}
              onChange={e => setForm(f => ({...f, summary: e.target.value}))} /></label>
          <div className="mk-field-row">
            <label className="mk-field"><span>{x.canDo} <small className="mk-muted">({x.onePerLine})</small></span>
              <textarea name="can_do" dir="auto" value={form.can} onChange={e => setForm(f => ({...f, can: e.target.value}))} /></label>
            <label className="mk-field"><span>{x.cannotDo} <small className="mk-muted">({x.onePerLine})</small></span>
              <textarea name="cannot_do" dir="auto" value={form.cannot} onChange={e => setForm(f => ({...f, cannot: e.target.value}))} /></label>
          </div>
          <label className="mk-field"><span>{x.notes}</span>
            <textarea name="notes" rows={2} maxLength={2000} dir="auto" placeholder={x.notesPh} value={form.notes}
              onChange={e => setForm(f => ({...f, notes: e.target.value}))} /></label>
          <div className="mk-admin-actions">
            <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" data-action="save-context" disabled={busy}>{busy ? a.busy : x.save}</button>
            {msg && <span className={msg.ok ? 'mk-muted' : 'mk-login-warn'} role="status">{msg.text}</span>}
          </div>
        </form>
      )}
    </section>
  );
}
