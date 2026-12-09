'use client';
// The company's clients: everyone who started a project with it, their projects and where each stands.
// After delivery the company admin ends a client's access (the client keeps a read-only view), and can
// give it back. Nothing is deleted.
import {useEffect, useMemo, useState} from 'react';
import CompanyFrame, {errorText} from '../../../components/company/CompanyFrame';
import Icon from '../../../components/platform/Icon';
import {EmptyState} from '../../../components/platform/PageParts';
import {LoadingBlock} from '../../../components/platform/Loading';
import {COMPANY_TEXT} from '../../../lib/companyText';
import {getClients, setClientAccess, type CompanyClient, type CompanyProfile} from '../../../lib/studio';
import {useShellLang} from '../../../lib/usePlatformLang';

type Tab = 'active' | 'ended' | 'all';
const TONE: Record<string, string> = {
  draft: 'intake', submitted: 'review', in_review: 'review', approved: 'approved', changes_requested: 'changes', declined: 'closed', withdrawn: 'closed',
};

function initials(name: string, email: string) {
  const parts = (name || email).trim().split(/\s+/);
  if (/[\u0600-\u06FF]/.test(parts[0] ?? '')) return parts[0][0];  // Arabic letters join: one letter reads better
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
}

function Clients({profile}: {profile: CompanyProfile}) {
  const {lang} = useShellLang();
  const k = COMPANY_TEXT[lang].clients;
  const admin = profile.role === 'admin';
  const [rows, setRows] = useState<CompanyClient[] | null>(null);
  const [tab, setTab] = useState<Tab>('active');
  const [q, setQ] = useState('');
  const [ending, setEnding] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => getClients().then(setRows).catch(e => setMsg({ok: false, text: errorText(e)}));
  useEffect(() => { void load(); }, []);

  const date = (iso: string) => new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
  const shown = useMemo(() => (rows ?? []).filter(c => (tab === 'all' || c.access === tab)
    && (!q.trim() || `${c.name} ${c.email}`.toLowerCase().includes(q.trim().toLowerCase()))), [rows, tab, q]);
  if (!rows) return <LoadingBlock />;
  if (rows.length === 0) {
    return <EmptyState icon="user" title={k.empty} body={k.emptyBody}><a className="mk-btn mk-btn-primary mk-btn-sm" href="/company/link">{COMPANY_TEXT[lang].pages.link.title}</a></EmptyState>;
  }
  const n = {active: rows.filter(c => c.access === 'active').length, ended: rows.filter(c => c.access === 'ended').length};
  const approved = rows.reduce((s, c) => s + c.counts.approved, 0);

  const act = async (c: CompanyClient, access: 'active' | 'ended') => {
    setBusy(true);
    try {
      await setClientAccess(c.client_id, access, access === 'ended' ? note : '');
      setMsg({ok: true, text: k.saved[access]}); setEnding(null); setNote(''); await load();
    } catch (e) { setMsg({ok: false, text: errorText(e)}); }
    finally { setBusy(false); }
  };

  return (
    <>
      <ul className="mk-kpis" data-section="client-stats">
        <li><Icon name="user" size={18} /><span><small>{k.stats.clients}</small><strong><bdi>{rows.length}</bdi></strong></span></li>
        <li data-tone="ok"><Icon name="check" size={18} /><span><small>{k.stats.active}</small><strong><bdi>{n.active}</bdi></strong></span></li>
        <li data-tone="muted"><Icon name="close" size={18} /><span><small>{k.stats.ended}</small><strong><bdi>{n.ended}</bdi></strong></span></li>
        <li><Icon name="doc" size={18} /><span><small>{k.stats.approved}</small><strong><bdi>{approved}</bdi></strong></span></li>
      </ul>
      {msg && <p className={`mk-toast ${msg.ok ? 'mk-ok' : 'mk-error'}`} role="status">{msg.text}</p>}
      <div className="mk-toolbar">
        <div className="mk-segment" role="tablist">
          {(['active', 'ended', 'all'] as Tab[]).map(t => (
            <button key={t} type="button" role="tab" aria-pressed={tab === t} data-tab={t} onClick={() => setTab(t)}>
              {k[t]} <bdi className="mk-count">{t === 'all' ? rows.length : n[t]}</bdi></button>
          ))}
        </div>
        <label className="mk-search"><Icon name="search" size={16} />
          <input type="search" value={q} placeholder={k.search} aria-label={k.search} onChange={e => setQ(e.target.value)} /></label>
      </div>
      {!admin && <p className="mk-note"><Icon name="user" size={14} />{k.adminOnly}</p>}

      {shown.length === 0 ? <p className="mk-card mk-muted">{k.none}</p> : (
        <ul className="mk-clients" data-section="clients">
          {shown.map(c => {
            const open = c.projects.filter(p => !p.submission || ['submitted', 'in_review', 'changes_requested'].includes(p.submission));
            const ready = c.access === 'active' && c.counts.approved > 0 && open.length === 0;
            return (
              <li key={c.client_id} className="mk-card mk-client" data-access={c.access} data-client={c.email}>
                <div className="mk-client-row">
                  <span className="mk-avatar" aria-hidden="true">{initials(c.name, c.email)}</span>
                  <div className="mk-client-id">
                    <strong><bdi>{c.name || c.email}</bdi></strong>
                    <small><bdi dir="ltr">{c.email}</bdi></small>
                  </div>
                  <ul className="mk-client-projects">
                    {c.projects.map(p => {
                      const st = p.submission ?? 'draft';
                      return (
                        <li key={p.id} data-status={st} title={k.kind[p.sector]}>
                          <Icon name={p.sector === 'real_estate' ? 'building' : 'phone'} size={14} />
                          <bdi>{p.name || k.unnamed[p.sector]}</bdi>
                          <span className={`mk-badge mk-badge-${TONE[st] ?? 'intake'}`}>{k.state[st] ?? st}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mk-client-meta">
                    <span>{k.since} <bdi>{date(c.first_at)}</bdi></span>
                    <span>{k.last} <bdi>{date(c.last_at)}</bdi></span>
                  </div>
                  <div className="mk-client-side">
                    {c.access === 'ended'
                      ? <span className="mk-badge mk-badge-closed"><Icon name="close" size={12} /> {k.ended}</span>
                      : ready ? <span className="mk-badge mk-badge-approved" title={k.readyHint}><Icon name="check" size={12} /> {k.ready}</span>
                        : <span className="mk-badge mk-badge-intake">{k.active}</span>}
                    {admin && ending !== c.client_id && (c.access === 'active'
                      ? <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" data-action="end-access" onClick={() => { setEnding(c.client_id); setNote(''); }}><Icon name="close" size={13} />{k.end}</button>
                      : <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" data-action="restore-access" disabled={busy} onClick={() => act(c, 'active')}><Icon name="undo" size={13} />{k.restore}</button>)}
                  </div>
                </div>
                {c.access === 'ended' && (
                  <p className="mk-note"><Icon name="history" size={14} />{k.endedOn} <bdi>{c.changed_at ? date(c.changed_at) : ''}</bdi>{c.note && <> · <bdi>{c.note}</bdi></>}</p>
                )}
                {admin && ending === c.client_id && (
                  <div className="mk-client-end">
                    <p className="mk-muted">{k.endHelp}</p>
                    <textarea rows={2} dir="auto" value={note} placeholder={k.notePh} onChange={e => setNote(e.target.value)} />
                    <div className="mk-row-actions">
                      <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="confirm-end" disabled={busy} onClick={() => act(c, 'ended')}>{k.confirmEnd}</button>
                      <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" onClick={() => { setEnding(null); setNote(''); }}>{k.cancel}</button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function ClientsPage() {
  return <CompanyFrame active="companyClients" page="clients">{({profile}) => <Clients profile={profile} />}</CompanyFrame>;
}
