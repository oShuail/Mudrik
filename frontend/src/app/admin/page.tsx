'use client';
// Mudrik admin dashboard (mudrik_admin accounts only; the API checks every call). Companies apply at
// /register-company and wait here: a Mudrik admin reads the application, accepts it (clients can then
// find the company) or rejects it with a reason the company sees. The admin can read and correct each
// company's description for the AI chat, see its accounts and catalog, and add other Mudrik admins.
import {useCallback, useEffect, useState, type FormEvent} from 'react';
import AppShell from '../../components/platform/AppShell';
import ContextEditor from '../../components/platform/ContextEditor';
import Icon from '../../components/platform/Icon';
import {PageHeader} from '../../components/platform/PageParts';
import {ApiError} from '../../lib/api';
import {
  addAdmin, decideCompany, getCompany, getOverview, listAdmins, listCompanies, saveCompanyContext,
  type CompanyDetail, type CompanyRow, type CompanyStatus, type Overview, type PlatformUser,
} from '../../lib/admin';
import {useShellLang} from '../../lib/usePlatformLang';
import {GUIDE_TEXT} from '../../lib/guideText';
import {LoadingBlock} from '../../components/platform/Loading';

type Tab = CompanyStatus | 'all';
const TONE: Record<CompanyStatus, string> = {pending: 'review', approved: 'approved', rejected: 'closed'};
const errorText = (e: unknown) => (e instanceof ApiError ? e.detail : e instanceof Error ? e.message : String(e));
const day = (iso: string, lang: string) => new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {day: 'numeric', month: 'short', year: 'numeric'});

function Detail({id, onChanged}: {id: string; onChanged: () => void}) {
  const {a, lang} = useShellLang();
  const m = a.adm, r = a.reg;
  const [c, setC] = useState<CompanyDetail | null>(null);
  const [failure, setFailure] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { getCompany(id).then(setC).catch(e => setFailure(errorText(e))); }, [id]);
  useEffect(() => { setC(null); setFailure(''); setRejecting(false); setReason(''); load(); }, [load]);

  const decide = async (decision: 'approve' | 'reject') => {
    if (decision === 'reject' && !reason.trim()) return setFailure(m.rejectReason);
    setBusy(true); setFailure('');
    try { await decideCompany(id, decision, reason); setRejecting(false); load(); onChanged(); }
    catch (e) { setFailure(errorText(e)); }
    finally { setBusy(false); }
  };

  if (!c) return failure ? <p className="mk-card mk-error" role="alert">{failure}</p> : <LoadingBlock lines={5} />;
  const app = c.application;
  return (
    <div className="mk-admin-detail" data-company={c.id}>
      <section className="mk-card">
        <h2 className="mk-card-title"><bdi>{c.name}</bdi>
          <span className={`mk-badge mk-badge-${TONE[c.status]}`} data-status={c.status}>{m.status[c.status]}</span></h2>
        <dl className="mk-facts">
          <div><dt>{r.sector}</dt><dd>{r.sectors[c.sector]}</dd></div>
          <div><dt>{m.link}</dt><dd><bdi dir="ltr">/start/{c.slug}</bdi></dd></div>
          <div><dt>{m.cols[3]}</dt><dd>{day(c.created_at, lang)}</dd></div>
          {c.review && <div><dt>{m.status[c.status]}</dt><dd>{m.decidedBy(c.review.by, day(c.review.at, lang))}
            {c.review.reason && <> · <bdi>{c.review.reason}</bdi></>}</dd></div>}
        </dl>
        <div className="mk-admin-actions">
          {c.status !== 'approved' && (
            <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="approve-company" disabled={busy}
              onClick={() => decide('approve')}><Icon name="check" size={16} />{m.approve}</button>
          )}
          {c.status !== 'rejected' && !rejecting && (
            <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="reject-company" onClick={() => setRejecting(true)}>{m.reject}</button>
          )}
        </div>
        {rejecting && (
          <div className="mk-form">
            <label className="mk-field"><span>{m.rejectReason}</span>
              <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} dir="auto" /></label>
            <div className="mk-admin-actions">
              <button type="button" className="mk-btn mk-btn-danger mk-btn-sm" data-action="confirm-reject" disabled={busy} onClick={() => decide('reject')}>{m.confirmReject}</button>
              <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" onClick={() => setRejecting(false)}>{a.cancel}</button>
            </div>
          </div>
        )}
        {failure && <p className="mk-login-warn" role="alert">{failure}</p>}
      </section>

      {app?.admin_email && (
        <section className="mk-card">
          <h2 className="mk-card-title">{m.application}</h2>
          <dl className="mk-facts">
            <div><dt>{r.adminName}</dt><dd><bdi>{app.admin_name}</bdi> · <bdi dir="ltr">{app.admin_email}</bdi></dd></div>
            {app.commercial_registration && <div><dt>{r.cr}</dt><dd><bdi dir="ltr">{app.commercial_registration}</bdi></dd></div>}
            {app.phone && <div><dt>{r.phone}</dt><dd><bdi dir="ltr">{app.phone}</bdi></dd></div>}
            {app.website && <div><dt>{r.website}</dt><dd><a href={app.website} target="_blank" rel="noreferrer noopener"><bdi dir="ltr">{app.website}</bdi></a></dd></div>}
            {app.description && <div><dt>{r.about}</dt><dd><bdi>{app.description}</bdi></dd></div>}
          </dl>
        </section>
      )}

      <ContextEditor value={c.context} editable openWhenEmpty={false} title={m.contextFor} note={m.contextNote}
        onSave={async v => { await saveCompanyContext(c.id, v); load(); onChanged(); }} />
      {c.context_text && (
        <details className="mk-card">
          <summary className="mk-label">{a.ctx.preview}</summary>
          <pre className="mk-ctx-preview" dir="auto">{c.context_text}</pre>
        </details>
      )}

      <div className="mk-two">
        <section className="mk-card">
          <h2 className="mk-card-title">{m.users} · <bdi>{c.users.length}</bdi></h2>
          <ul className="mk-flist">
            {c.users.map(u => <li key={u.id}><strong><bdi>{u.name || u.email}</bdi></strong>
              <span className="mk-flist-tags"><bdi dir="ltr">{u.email}</bdi><span className="mk-badge">{a.roles[u.role] ?? u.role}</span></span></li>)}
          </ul>
        </section>
        <section className="mk-card">
          <h2 className="mk-card-title">{m.catalog}</h2>
          <p><strong>{m.features(c.catalog.length)}</strong></p>
          <p className="mk-muted"><bdi dir="ltr">{c.catalog_source}</bdi></p>
        </section>
      </div>
    </div>
  );
}

function Admins() {
  const {a} = useShellLang();
  const m = a.adm;
  const [rows, setRows] = useState<PlatformUser[]>([]);
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  const load = useCallback(() => { listAdmins().then(setRows).catch(e => setMsg({ok: false, text: errorText(e)})); }, []);
  useEffect(load, [load]);
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, d = new FormData(form);
    try {
      await addAdmin({email: String(d.get('email')).trim(), name: String(d.get('name')).trim(), password: String(d.get('password'))});
      form.reset(); setMsg({ok: true, text: m.added}); load();
    } catch (err) { setMsg({ok: false, text: errorText(err)}); }
  };
  return (
    <details className="mk-fold" data-section="mudrik-admins">
      <summary>
        <span className="mk-fold-icon"><Icon name="user" size={18} /></span>
        <strong>{m.admins} <span className="mk-count">{rows.length}</span></strong>
        <span className="mk-fold-chevron" aria-hidden="true" />
      </summary>
      <div className="mk-fold-body"><section className="mk-card">
      <ul className="mk-flist">
        {rows.map(u => <li key={u.id}><strong><bdi>{u.name || u.email}</bdi></strong><span className="mk-flist-tags"><bdi dir="ltr">{u.email}</bdi></span></li>)}
      </ul>
      <details>
        <summary className="mk-label">{m.addAdmin}</summary>
        <form className="mk-form" onSubmit={add}>
          <div className="mk-field-row">
            <label className="mk-field"><span>{a.name}</span><input name="name" dir="auto" maxLength={200} /></label>
            <label className="mk-field"><span>{a.email}</span><input name="email" type="email" required dir="ltr" /></label>
          </div>
          <label className="mk-field"><span>{a.password}</span><input name="password" type="password" required minLength={8} dir="ltr" autoComplete="new-password" placeholder={a.passwordHint} /></label>
          <button type="submit" className="mk-btn mk-btn-ghost mk-btn-xs">{a.add}</button>
        </form>
      </details>
      {msg && <p className={msg.ok ? 'mk-toast' : 'mk-login-warn'} role="status">{msg.text}</p>}
      </section></div>
    </details>
  );
}

function Dashboard() {
  const {a, lang} = useShellLang();
  const m = a.adm, r = a.reg;
  const [overview, setOverview] = useState<Overview | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [rows, setRows] = useState<CompanyRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [failure, setFailure] = useState('');

  const refresh = useCallback(() => {
    getOverview().then(o => { setOverview(o); setTab(t => t ?? (o.companies.pending ? 'pending' : 'all')); })
      .catch(e => setFailure(errorText(e)));
  }, []);
  useEffect(refresh, [refresh]);
  const loadRows = useCallback(() => {
    if (tab) listCompanies(tab === 'all' ? undefined : tab).then(setRows).catch(e => setFailure(errorText(e)));
  }, [tab]);
  useEffect(loadRows, [loadRows]);
  useEffect(() => { if (!selected && rows.length) setSelected(rows[0].id); }, [rows, selected]);
  const changed = useCallback(() => { refresh(); loadRows(); }, [refresh, loadRows]);

  const stats: [string, string, number][] = overview ? [
    ['history', m.stats.pending, overview.companies.pending], ['building', m.stats.approved, overview.companies.approved],
    ['user', m.stats.clients, overview.clients], ['folder', m.stats.projects, overview.projects], ['doc', m.stats.submissions, overview.submissions],
  ] : [];

  return (
    <div className="mk-page">
      <PageHeader title={m.title} subtitle={m.subtitle} />
      {failure && <p className="mk-card mk-error" role="alert">{failure}</p>}
      <ul className="mk-stats mk-stats-5">
        {stats.map(([icon, label, n]) => (
          <li key={label} className="mk-card mk-stat">
            <span className="mk-feature-icon"><Icon name={icon} size={20} /></span>
            <span><small>{label}</small><strong><bdi>{n}</bdi></strong></span>
          </li>
        ))}
      </ul>
      <div className="mk-admin-grid">
        <section className="mk-card">
          <div className="mk-tabs mk-segment" role="group" aria-label={m.title}>
            {(['pending', 'approved', 'rejected', 'all'] as const).map(k => (
              <button key={k} type="button" aria-pressed={tab === k} data-tab={k} onClick={() => { setTab(k); setSelected(null); }}>
                {m.tabs[k]}{k !== 'all' && overview ? <> · <bdi>{overview.companies[k]}</bdi></> : null}
              </button>
            ))}
          </div>
          <div className="mk-admin-list" role="list">
            {rows.length === 0 ? <p className="mk-empty-line"><Icon name="check" size={16} />{tab === 'pending' ? GUIDE_TEXT[lang].admin.allDone : m.none}</p> : rows.map(c => (
              <button key={c.id} type="button" role="listitem" className="mk-admin-row" aria-pressed={selected === c.id}
                data-company={c.id} onClick={() => setSelected(c.id)}>
                <strong><bdi>{c.name}</bdi></strong>
                <span className={`mk-badge mk-badge-${TONE[c.status]}`}>{m.status[c.status]}</span>
                <small>{r.sectors[c.sector]} · <bdi dir="ltr">{c.slug}</bdi> · {day(c.created_at, lang)}</small>
                <small>{c.has_context ? m.hasContext : m.noContext}</small>
              </button>
            ))}
          </div>
        </section>
        <div>{selected ? <Detail key={selected} id={selected} onChanged={changed} /> : <p className="mk-muted mk-card">{m.pick}</p>}</div>
      </div>
      <Admins />
    </div>
  );
}

export default function AdminPage() {
  return <AppShell active="admin" requires="mudrik"><Dashboard /></AppShell>;
}
