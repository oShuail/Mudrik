'use client';
// What a studio can and cannot build, in its own words. The backend adds it to the AI chat's prompt for
// this studio's projects (spec_builder.studio_context_block), so the assistant suggests what the studio
// builds and tells the client what it does not build. Company admins edit it on /company; Mudrik admins
// can correct it on /admin. Reviewers see it read-only.
import {useEffect, useState, type FormEvent} from 'react';
import Icon from './Icon';
import type {StudioContext} from '../../lib/studio';
import {useShellLang} from '../../lib/usePlatformLang';
import {GUIDE_TEXT} from '../../lib/guideText';

const lines = (text: string) => text.split('\n').map(x => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);

export default function ContextEditor({value, editable, onSave, title, note, openWhenEmpty = true}: {
  value: StudioContext; editable: boolean; onSave: (v: StudioContext) => Promise<unknown>; title?: string; note?: string;
  /** the company itself starts writing at once; a Mudrik admin sees the empty state first */
  openWhenEmpty?: boolean;
}) {
  const {a, lang} = useShellLang();
  const x = a.ctx, gx = GUIDE_TEXT[lang].ctx;
  const filled = !!(value.summary || value.can_do.length || value.cannot_do.length || value.notes);
  // A read view first (what clients' assistant is told); the form opens on "Edit", or at once while empty.
  const [editing, setEditing] = useState(!filled && openWhenEmpty);
  useEffect(() => { if (!filled && openWhenEmpty) setEditing(true); }, [filled, openWhenEmpty]);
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
      setMsg({ok: true, text: a.saved}); setEditing(false);
    } catch (err) { setMsg({ok: false, text: err instanceof Error ? err.message : String(err)}); }
    finally { setBusy(false); }
  };
  const empty = !value.summary && !value.can_do.length && !value.cannot_do.length && !value.notes;

  const view = (
    <div className="mk-ctx-view" hidden={editable && editing}>
      {empty ? <p className="mk-muted">{gx.empty}</p> : (
        <>
          {value.summary && <p className="mk-ctx-summary"><bdi>{value.summary}</bdi></p>}
          <div className="mk-ctx-cols">
            <div className="mk-ctx-col" data-kind="can">
              <h3><Icon name="check" size={16} />{gx.can} <span className="mk-count">{value.can_do.length}</span></h3>
              <ul>{value.can_do.map(i => <li key={i}><bdi>{i}</bdi></li>)}</ul>
            </div>
            <div className="mk-ctx-col" data-kind="cannot">
              <h3><Icon name="close" size={16} />{gx.cannot} <span className="mk-count">{value.cannot_do.length}</span></h3>
              <ul>{value.cannot_do.map(i => <li key={i}><bdi>{i}</bdi></li>)}</ul>
            </div>
          </div>
          {value.notes && <p className="mk-ctx-notes"><strong>{gx.notes}</strong><bdi>{value.notes}</bdi></p>}
        </>
      )}
    </div>
  );

  return (
    <section className="mk-card mk-ctx" data-section="ai-context" data-editing={editable && editing}>
      <div className="mk-card-head">
        <div>
          <h2 className="mk-card-title"><Icon name="spark" size={18} /> {title ?? x.title}</h2>
          <p className="mk-muted">{note ?? x.body}</p>
        </div>
        {editable && (filled || !editing) && (
          <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="edit-context" aria-expanded={editing}
            onClick={() => setEditing(e => !e)}><Icon name={editing ? 'close' : 'pen'} size={16} />{editing ? gx.cancel : gx.edit}</button>
        )}
      </div>
      {view}
      {editable && (
        <form className="mk-form mk-ctx-form" onSubmit={save} hidden={!editing}>
          <label className="mk-field"><span>{x.summary}</span>
            <textarea name="summary" rows={3} maxLength={2000} dir="auto" placeholder={x.summaryPh} value={form.summary}
              onChange={e => setForm(f => ({...f, summary: e.target.value}))} /></label>
          <div className="mk-field-row">
            <label className="mk-field"><span>{x.canDo} <small className="mk-muted">({x.onePerLine})</small></span>
              <textarea name="can_do" rows={6} dir="auto" value={form.can} onChange={e => setForm(f => ({...f, can: e.target.value}))} /></label>
            <label className="mk-field"><span>{x.cannotDo} <small className="mk-muted">({x.onePerLine})</small></span>
              <textarea name="cannot_do" rows={6} dir="auto" value={form.cannot} onChange={e => setForm(f => ({...f, cannot: e.target.value}))} /></label>
          </div>
          <label className="mk-field"><span>{x.notes}</span>
            <textarea name="notes" rows={2} maxLength={2000} dir="auto" placeholder={x.notesPh} value={form.notes}
              onChange={e => setForm(f => ({...f, notes: e.target.value}))} /></label>
          <div className="mk-admin-actions">
            <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" data-action="save-context" disabled={busy}>{busy ? a.busy : x.save}</button>
          </div>
        </form>
      )}
      {msg && <p className={msg.ok ? 'mk-toast' : 'mk-login-warn'} role="status">{msg.text}</p>}
    </section>
  );
}
