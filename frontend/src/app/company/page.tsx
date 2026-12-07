'use client';
// 6.2 Studio dashboard. Signed-in reviewers (6.3 sign-in) see only their company's data; the API enforces
// it. Inbox of sent proposals (budget fit, risk flags, days waiting), a review page for the locked
// version (read-only prototype, feasibility, estimate, similar past projects, change history) and the
// decision: approve, request changes with comments pinned to features or screens, or decline with a
// reason. Onboarding: catalog CSV import, hourly rates, past projects and settings. App Maker | Real
// estate switch from the start (real estate plan R6.1): same inbox, filtered by sector.
import {useCallback, useEffect, useState, type FormEvent} from 'react';
import AppShell from '../../components/platform/AppShell';
import Icon from '../../components/platform/Icon';
import PhonePreview from '../../components/platform/PhonePreview';
import {PageHeader, appName} from '../../components/platform/PageParts';
import {ApiError} from '../../lib/api';
import {fitTone, num} from '../../lib/scope';
import {
  decide, demoLoginAvailable, downloadExport, getInbox, getProfile, getSubmission, importCatalog, saveRates,
  signIn, signOut, startReview, studioUser, type CompanyProfile, type DecisionBody, type InboxRow, type NewComment,
  type Sector, type StudioUser, type Submission,
} from '../../lib/studio';
import {useShellLang} from '../../lib/usePlatformLang';

const STATUS_TONE: Record<string, string> = {
  submitted: 'intake', in_review: 'review', approved: 'approved', changes_requested: 'changes', declined: 'closed', withdrawn: 'closed',
};
const errorText = (e: unknown) => (e instanceof ApiError ? e.detail : String(e));

function SignIn({onDone}: {onDone: (u: StudioUser) => void}) {
  const {f} = useShellLang();
  const c = f.company, l = f.login;
  const [demo, setDemo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  useEffect(() => { void demoLoginAvailable().then(setDemo); }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true); setWrong('');
    try { onDone(await signIn(String(data.get('email')), String(data.get('password')))); }
    catch (err) { setWrong(err instanceof ApiError && err.status === 401 ? l.wrong : errorText(err)); }
    finally { setBusy(false); }
  }
  return (
    <section className="mk-card mk-login-card">
      <h2>{c.signInTitle}</h2>
      <p className="mk-muted">{c.signInBody}</p>
      <form className="mk-form" onSubmit={submit}>
        <label><span>{l.email}</span><input type="email" name="email" required autoComplete="username" dir="ltr" placeholder={l.emailPh} /></label>
        <label><span>{l.password}</span><input type="password" name="password" required autoComplete="current-password" dir="ltr" /></label>
        <button type="submit" className="mk-btn mk-btn-primary" disabled={busy}>{busy ? l.signingIn : l.submit}</button>
        {wrong && <p role="alert" className="mk-login-warn">{wrong}</p>}
      </form>
      {demo && <p className="mk-note"><Icon name="user" size={14} /><bdi dir="ltr">{c.demoHint}</bdi></p>}
    </section>
  );
}

function Review({id, onChanged}: {id: string; onChanged: () => void}) {
  const {f, p, lang} = useShellLang();
  const c = f.company, L = f.labels, r = f.proposal;
  const [sub, setSub] = useState<Submission | null>(null);
  const [failure, setFailure] = useState('');
  const [choice, setChoice] = useState<DecisionBody['decision']>('approve');
  const [reason, setReason] = useState('');
  const [comments, setComments] = useState<NewComment[]>([]);
  const [override, setOverride] = useState({sar_min: '', sar_max: '', reason: ''});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSub(null); setFailure(''); setComments([]); setReason(''); setChoice('approve');
    setOverride({sar_min: '', sar_max: '', reason: ''});
    // Opening a new proposal starts the review (the client can no longer withdraw it).
    getSubmission(id).then(s => (s.status === 'submitted' ? startReview(id) : s))
      .then(s => { setSub(s); onChanged(); }).catch(e => setFailure(errorText(e)));
  }, [id, onChanged]);

  if (!sub) return failure ? <p className="mk-card mk-error" role="alert">{failure}</p> : <p className="mk-muted" role="status">{p.common.loading}</p>;
  const spec = sub.spec, scope = sub.scope;
  const open = sub.status === 'in_review' || sub.status === 'submitted';
  const flagged = scope.feasibility.filter(x => x.status !== 'supported');
  const targets = (type: NewComment['target_type']) =>
    type === 'feature' ? spec.features.map(x => [x.id, x.title || x.catalog_id || x.id] as const)
    : type === 'screen' ? spec.screens.map(x => [x.id, x.title || x.id] as const) : [['', r.general] as const];
  const nameOf = (type: string, tid: string) => targets(type as NewComment['target_type']).find(([k]) => k === tid)?.[1] ?? tid;

  async function submitDecision(e: FormEvent) {
    e.preventDefault();
    if (choice === 'request_changes' && !comments.some(x => x.text.trim())) return setFailure(c.needComment);
    if (choice === 'decline' && !reason.trim()) return setFailure(c.needReason);
    const withOverride = override.sar_min && override.sar_max && override.reason.trim();
    setBusy(true); setFailure('');
    try {
      setSub(await decide(id, {
        decision: choice, reason,
        comments: choice === 'request_changes' ? comments.filter(x => x.text.trim()) : [],
        estimate_override: withOverride ? {sar_min: Number(override.sar_min), sar_max: Number(override.sar_max), reason: override.reason} : null,
      }));
      onChanged();
    } catch (err) { setFailure(errorText(err)); }
    finally { setBusy(false); }
  }

  return (
    <div className="mk-review-grid">
      <div className="mk-stage">
        <PhonePreview spec={spec} title={appName(spec)} />
        <p className="mk-label">{p.common.readOnly} · <bdi>v{sub.version}</bdi></p>
      </div>
      <div className="mk-review-side">
        <section className="mk-card">
          <div className="mk-proposal-title">
            <div><p className="mk-label">{c.reviewOf}</p><h2><bdi>{appName(spec) || p.projects.unnamed}</bdi></h2></div>
            <div className="mk-meta-row">
              <span className={`mk-badge mk-badge-${STATUS_TONE[sub.status]}`}>{c.statusLabel[sub.status]}</span>
              <span className="mk-badge"><bdi>v{sub.version}</bdi></span>
            </div>
          </div>
          <p className="mk-note"><Icon name="eye" size={14} />{c.reviewLocked(sub.version)}</p>
          <dl className="mk-facts">
            <div><dt>{r.clientBudget}</dt><dd><bdi>{spec.constraints?.budget_sar_max ? `${num(spec.constraints.budget_sar_max, lang)} ${r.sar}` : r.notSet}</bdi></dd></div>
            <div><dt>{r.estimate}</dt><dd><bdi>{num(scope.estimate.sar_min, lang)}–{num(scope.estimate.sar_max, lang)} {r.sar}</bdi></dd></div>
            <div><dt>{r.hours}</dt><dd><bdi>{num(scope.estimate.hours_min, lang)}–{num(scope.estimate.hours_max, lang)}</bdi></dd></div>
            <div><dt>{c.cols[1]}</dt><dd><span className={`mk-badge mk-badge-${fitTone(scope.budget_fit)}`}>{L.fit[scope.budget_fit] ?? scope.budget_fit}</span></dd></div>
          </dl>
          {scope.estimate.unpriced.length > 0 && <p className="mk-muted">{r.unpriced}: <bdi>{scope.estimate.unpriced.join('، ')}</bdi></p>}
          <div className="mk-submit-actions mk-no-print">
            <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={() => downloadExport(id).catch(e => setFailure(errorText(e)))}><Icon name="doc" size={14} />{c.exportJson}</button>
            <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={() => window.print()}><Icon name="doc" size={14} />{c.print}</button>
          </div>
        </section>

        <section className="mk-card">
          <h2 className="mk-card-title">{r.features} · <bdi>{spec.features.length}</bdi> · {r.screens} · <bdi>{spec.screens.length}</bdi></h2>
          <ul className="mk-flist">
            {spec.features.map(x => (
              <li key={x.id}>
                <strong><bdi>{x.title || x.catalog_id || x.id}</bdi></strong>
                <span className="mk-flist-tags">
                  {x.priority && <span className="mk-badge">{L.priority[x.priority]}</span>}
                  {x.status !== 'included' && <span className="mk-badge mk-badge-review">{x.status === 'excluded' ? r.excluded : r.review}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mk-card">
          <h2 className="mk-card-title">{c.feasibility} · <bdi>{scope.feasibility.length}</bdi></h2>
          <p className="mk-meta-row"><span className="mk-badge mk-badge-approved">{L.feasibility.supported} · {scope.feasibility.length - flagged.length}</span></p>
          <ul className="mk-flist">
            {flagged.map(x => (
              <li key={x.feature_id}>
                <strong><bdi>{x.feature_id}</bdi></strong>
                <span className="mk-flist-tags"><span className={`mk-badge mk-badge-${fitTone(x.status)}`}>{L.feasibility[x.status] ?? x.status}</span></span>
                {x.reason && <small className="mk-muted"><bdi>{x.reason}</bdi></small>}
              </li>
            ))}
          </ul>
        </section>

        <section className="mk-card">
          <h2 className="mk-card-title">{c.similar}</h2>
          <p className="mk-note"><Icon name="layers" size={14} />{c.similarNote}</p>
          {sub.similar_projects.length === 0 ? <p className="mk-muted">{c.noSimilar}</p> : (
            <ul className="mk-flist">
              {sub.similar_projects.map(x => (
                <li key={x.id}>
                  <strong><bdi>{x.title}</bdi></strong>
                  <span className="mk-flist-tags">
                    <span className="mk-badge">{c.overlap} <bdi>{Math.round(x.overlap * 100)}%</bdi></span>
                    {x.actual_hours && <span className="mk-badge">{c.actualHours} <bdi>{num(x.actual_hours, lang)}</bdi></span>}
                    {x.duration_weeks && <span className="mk-badge"><bdi>{x.duration_weeks}</bdi> {c.weeks}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mk-card">
          <h2 className="mk-card-title">{c.history} · <bdi>{sub.history.length}</bdi></h2>
          <ol className="mk-mini-history" reversed>
            {[...sub.history].reverse().slice(0, 8).map(v => (
              <li key={v.version}>
                <bdi>v{v.version}</bdi>
                <span className={`mk-badge mk-type-${v.change_type}`}>{p.versions.types[v.change_type] ?? v.change_type}</span>
                <small className="mk-muted"><bdi>{v.change_summary}</bdi></small>
              </li>
            ))}
          </ol>
        </section>

        <section className="mk-card mk-decision">
          <h2 className="mk-card-title">{c.decision}</h2>
          {!open ? (
            <>
              <p><span className={`mk-badge mk-badge-${STATUS_TONE[sub.status]}`}>{c.statusLabel[sub.status]}</span>{' '}
                {sub.decision && <small className="mk-muted"><bdi>{c.decidedBy(sub.decision.by)}</bdi></small>}</p>
              {sub.decision?.reason && <p><strong>{r.reason}: </strong><bdi>{sub.decision.reason}</bdi></p>}
              {sub.comments.length > 0 && (
                <ul className="mk-comments">
                  {sub.comments.map(x => (
                    <li key={x.id}><span className="mk-badge">{r.target[x.target_type]}{x.target_type !== 'general' && <>: <bdi>{nameOf(x.target_type, x.target_id)}</bdi></>}</span><bdi>{x.text}</bdi></li>
                  ))}
                </ul>
              )}
              {sub.estimate_overrides.map(o => (
                <p key={o.at} className="mk-note"><Icon name="gauge" size={14} />
                  <bdi>{num(o.original.sar_min, lang)}–{num(o.original.sar_max, lang)} → {num(o.sar_min, lang)}–{num(o.sar_max, lang)} {r.sar}: {o.reason}</bdi></p>
              ))}
            </>
          ) : (
            <form className="mk-form" onSubmit={submitDecision}>
              <div className="mk-segment" role="group" aria-label={c.decision}>
                {(['approve', 'request_changes', 'decline'] as const).map(d => (
                  <button key={d} type="button" aria-pressed={choice === d} onClick={() => { setChoice(d); setFailure(''); }}>
                    <Icon name={d === 'approve' ? 'check' : d === 'decline' ? 'close' : 'pen'} size={16} />
                    <span>{d === 'approve' ? c.approve : d === 'decline' ? c.decline : c.requestChanges}</span>
                  </button>
                ))}
              </div>
              {choice === 'request_changes' && (
                <div className="mk-rates">
                  {comments.map((x, i) => (
                    <div key={i} className="mk-comment-row">
                      <label className="mk-field"><span>{c.commentHint}</span>
                        <select value={`${x.target_type}:${x.target_id}`} onChange={e => {
                          const at = e.target.value.indexOf(':');
                          const target_type = e.target.value.slice(0, at) as NewComment['target_type'], target_id = e.target.value.slice(at + 1);
                          setComments(cs => cs.map((y, j) => (j === i ? {...y, target_type, target_id} : y)));
                        }}>
                          {(['feature', 'screen', 'general'] as const).map(type => (
                            <optgroup key={type} label={r.target[type]}>
                              {targets(type).map(([k, name]) => <option key={k} value={`${type}:${k}`}>{name}</option>)}
                            </optgroup>
                          ))}
                        </select>
                      </label>
                      <label className="mk-field"><span>{c.commentPh}</span>
                        <input value={x.text} onChange={e => setComments(cs => cs.map((y, j) => (j === i ? {...y, text: e.target.value} : y)))} />
                      </label>
                      <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={() => setComments(cs => cs.filter((_, j) => j !== i))}>{c.remove}</button>
                    </div>
                  ))}
                  <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs"
                    onClick={() => setComments(cs => [...cs, {target_type: 'feature', target_id: spec.features[0]?.id ?? '', text: ''}])}>
                    <Icon name="plus" size={14} />{c.addComment}</button>
                </div>
              )}
              {choice !== 'request_changes' && (
                <label className="mk-field"><span>{choice === 'decline' ? c.reasonHint : c.approveNote}</span>
                  <textarea value={reason} onChange={e => setReason(e.target.value)} placeholder={choice === 'decline' ? c.reasonPh : ''} />
                </label>
              )}
              <details>
                <summary className="mk-label">{c.override}</summary>
                <p className="mk-note">{c.overrideNote}</p>
                <div className="mk-field-row">
                  <label className="mk-field"><span>{c.min}</span><input type="number" min={0} dir="ltr" value={override.sar_min} onChange={e => setOverride(o => ({...o, sar_min: e.target.value}))} /></label>
                  <label className="mk-field"><span>{c.max}</span><input type="number" min={0} dir="ltr" value={override.sar_max} onChange={e => setOverride(o => ({...o, sar_max: e.target.value}))} /></label>
                </div>
                <label className="mk-field"><span>{c.overrideReason}</span><input value={override.reason} onChange={e => setOverride(o => ({...o, reason: e.target.value}))} /></label>
              </details>
              <button type="submit" className={`mk-btn mk-btn-sm ${choice === 'decline' ? 'mk-btn-danger' : 'mk-btn-primary'}`} disabled={busy}>{c.send}</button>
            </form>
          )}
          {failure && <p className="mk-error mk-card" role="alert">{failure}</p>}
        </section>
      </div>
    </div>
  );
}

function Onboarding({profile, reload}: {profile: CompanyProfile; reload: () => void}) {
  const {f, lang} = useShellLang();
  const c = f.company;
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [rates, setRates] = useState(profile.rates.map(x => ({...x, hourly_rate_sar: String(x.hourly_rate_sar)})));
  useEffect(() => { setRates(profile.rates.map(x => ({...x, hourly_rate_sar: String(x.hourly_rate_sar)}))); }, [profile.rates]);

  async function upload(file: File | undefined) {
    if (!file) return;
    try { const r = await importCatalog(file); setMsg({ok: true, text: c.importDone(r.imported)}); reload(); }
    catch (e) { setMsg({ok: false, text: errorText(e)}); }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    try { await saveRates(rates.map(x => ({role: x.role, hourly_rate_sar: Number(x.hourly_rate_sar)}))); setMsg({ok: true, text: c.ratesSaved}); reload(); }
    catch (err) { setMsg({ok: false, text: errorText(err)}); }
  }
  const pr = profile.profile;
  return (
    <section className="mk-onboarding">
      <div className="mk-section-head"><h2>{c.onboarding}</h2></div>
      {msg && <p className={`mk-card ${msg.ok ? 'mk-ok' : 'mk-error'}`} role="status">{msg.text}</p>}
      <div className="mk-two">
        <section className="mk-card">
          <h2 className="mk-card-title">{c.catalog}</h2>
          <p><strong>{c.catalogCount(profile.catalog_count)}</strong></p>
          <p className="mk-muted">{c.source}: <bdi dir="ltr">{profile.catalog_source}</bdi></p>
          <label className="mk-btn mk-btn-ghost mk-btn-sm">
            <Icon name="plus" size={16} />{c.importCsv}
            <input type="file" accept=".csv,text/csv" hidden onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <p className="mk-note"><Icon name="layers" size={14} />{c.importHint}</p>
        </section>
        <section className="mk-card">
          <h2 className="mk-card-title">{c.rates}</h2>
          <form className="mk-rates" onSubmit={save}>
            {rates.map((x, i) => (
              <div key={x.role} className="mk-field-row">
                <span className="mk-label"><bdi dir="ltr">{x.role}</bdi></span>
                <label className="mk-field"><span className="mk-sr">{c.rate}</span>
                  <input type="number" min={1} dir="ltr" value={x.hourly_rate_sar} aria-label={`${x.role} ${c.rate}`}
                    onChange={e => setRates(rs => rs.map((y, j) => (j === i ? {...y, hourly_rate_sar: e.target.value} : y)))} />
                </label>
              </div>
            ))}
            <button type="submit" className="mk-btn mk-btn-ghost mk-btn-xs">{c.saveRates}</button>
          </form>
        </section>
        <section className="mk-card">
          <h2 className="mk-card-title">{c.pastProjects} · <bdi>{profile.past_projects.length}</bdi></h2>
          <ul className="mk-flist">
            {profile.past_projects.slice(0, 6).map(x => (
              <li key={x.id}><strong><bdi>{x.title}</bdi></strong>
                <span className="mk-flist-tags">{x.actual_hours && <span className="mk-badge"><bdi>{num(x.actual_hours, lang)}</bdi> h</span>}</span></li>
            ))}
          </ul>
        </section>
        <section className="mk-card">
          <h2 className="mk-card-title">{c.settings}</h2>
          <dl className="mk-facts">
            <div><dt>{c.signedInAs}</dt><dd><bdi dir="ltr">{profile.reviewer}</bdi></dd></div>
            <div><dt>{c.minProject}</dt><dd><bdi>{num(pr.minimum_project_sar, lang)} {f.proposal.sar}</bdi></dd></div>
            <div><dt>{c.timeline}</dt><dd><bdi>{pr.typical_timeline_weeks.join('–')}</bdi> {c.weeks}</dd></div>
          </dl>
          {pr.demo_data && <p className="mk-meta-row"><span className="mk-badge mk-badge-review">{c.demoData}</span></p>}
        </section>
      </div>
    </section>
  );
}

function Company() {
  const {t, f, p, lang} = useShellLang();
  const c = f.company, L = f.labels;
  const [user, setUser] = useState<StudioUser | null | undefined>(undefined);
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [sector, setSector] = useState<Sector>('app_maker');
  const [rows, setRows] = useState<InboxRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [failure, setFailure] = useState('');

  useEffect(() => { setUser(studioUser()); }, []);
  const load = useCallback(() => {
    if (!studioUser()) return;
    getInbox(sector).then(setRows).catch(e => { setFailure(errorText(e)); if (!studioUser()) setUser(null); });
  }, [sector]);
  const loadProfile = useCallback(() => { getProfile().then(setProfile).catch(e => setFailure(errorText(e))); }, []);
  useEffect(() => { if (user) { load(); loadProfile(); } }, [user, load, loadProfile]);
  useEffect(() => { setSelected(null); }, [sector]);

  const count = (s: string) => rows.filter(r => r.status === s).length;
  const stats: [string, string, number][] = [
    ['doc', c.pending, count('submitted')], ['eye', c.inReview, count('in_review')],
    ['check', c.approved, count('approved')], ['history', c.changes, count('changes_requested')],
  ];

  if (user === undefined) return <p className="mk-muted" role="status">{p.common.loading}</p>;
  if (!user) return (
    <div className="mk-page">
      <PageHeader title={t.nav.company} subtitle={c.subtitle} />
      <SignIn onDone={setUser} />
    </div>
  );

  return (
    <div className="mk-page">
      <PageHeader title={t.nav.company} subtitle={c.subtitle} actions={
        <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" onClick={() => { signOut(); setUser(null); setRows([]); setProfile(null); }}>
          <Icon name="user" size={18} />{c.signOut}
        </button>
      } />
      <div className="mk-studio-bar mk-no-print">
        <p className="mk-muted">{c.signedInAs} <bdi dir="ltr">{user.email}</bdi>{profile && <> · <bdi>{profile.profile.name}</bdi></>}</p>
        <div className="mk-segment" role="group" aria-label="sector">
          {(['app_maker', 'real_estate'] as const).map(s => (
            <button key={s} type="button" aria-pressed={sector === s} onClick={() => setSector(s)}>
              <Icon name={s === 'app_maker' ? 'phone' : 'building'} size={16} /><span>{c.sector[s]}</span>
            </button>
          ))}
        </div>
      </div>
      {failure && <p className="mk-card mk-error" role="alert">{failure}</p>}

      <ul className="mk-stats mk-no-print">
        {stats.map(([icon, label, n]) => (
          <li key={label} className="mk-card mk-stat">
            <span className="mk-feature-icon"><Icon name={icon} size={20} /></span>
            <span><small>{label}</small><strong><bdi>{n}</bdi></strong></span>
          </li>
        ))}
      </ul>

      <section className="mk-card mk-inbox mk-no-print">
        <h2 className="mk-card-title">{c.inbox} · <bdi>{rows.length}</bdi></h2>
        <div className="mk-table" role="table" aria-label={c.inbox}>
          <div role="row" className="mk-table-head">{c.cols.map(col => <span role="columnheader" key={col}>{col}</span>)}</div>
          {rows.length === 0 ? (
            <div role="row" className="mk-table-empty">
              <span role="cell">
                <Icon name="doc" size={22} />
                <strong>{c.inboxEmpty}</strong>
                <small>{sector === 'real_estate' ? c.reNote : c.inboxNone}</small>
              </span>
            </div>
          ) : rows.map(row => (
            <button key={row.id} type="button" role="row" className="mk-row-btn" aria-pressed={selected === row.id} onClick={() => setSelected(row.id)}>
              <span role="cell"><strong><bdi>{row.app_name || p.projects.unnamed}</bdi></strong>
                <small><bdi>v{row.version}</bdi> · <bdi>{num(row.estimate.sar_min, lang)}–{num(row.estimate.sar_max, lang)}</bdi> {f.proposal.sar}</small></span>
              <span role="cell"><span className={`mk-badge mk-badge-${fitTone(row.budget_fit)}`}>{L.fit[row.budget_fit] ?? row.budget_fit}</span></span>
              <span role="cell"><bdi>{c.flags(row.risk_flags)}</bdi></span>
              <span role="cell"><bdi>{c.days(row.days_waiting)}</bdi></span>
              <span role="cell"><span className={`mk-badge mk-badge-${STATUS_TONE[row.status]}`}>{c.statusLabel[row.status]}</span></span>
            </button>
          ))}
        </div>
      </section>

      <section className="mk-review">
        {selected ? <Review id={selected} onChanged={load} /> : rows.length > 0 && <p className="mk-muted mk-no-print">{c.pick}</p>}
      </section>

      {profile && <Onboarding profile={profile} reload={loadProfile} />}
    </div>
  );
}

export default function CompanyPage() {
  return <AppShell active="company"><Company /></AppShell>;
}
