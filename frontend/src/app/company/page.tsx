'use client';
// 6.2 Studio dashboard, for studio accounts only (AppShell asks for sign-in; the API scopes every call to
// the signed-in user's studio). Inbox of sent proposals (budget fit, risk flags, days waiting), a review page for the locked
// version (read-only prototype, feasibility, estimate, similar past projects, change history) and the
// decision: approve, request changes with comments pinned to features or screens, or decline with a
// reason. Onboarding: catalog CSV import, hourly rates, past projects, settings and what the studio
// builds for the AI chat. A company has one sector; a new company is "pending" until a Mudrik admin
// accepts it (it can set up meanwhile, and clients cannot see it).
import {useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import AppShell from '../../components/platform/AppShell';
import Icon from '../../components/platform/Icon';
import PhonePreview from '../../components/platform/PhonePreview';
import ContextEditor from '../../components/platform/ContextEditor';
import SetupGuide, {type SetupStep} from '../../components/platform/SetupGuide';
import FeatureList from '../../components/platform/FeatureList';
import {GUIDE_TEXT} from '../../lib/guideText';
import OfficeReview from '../../components/realestate/OfficeReview';
import OfficeSettings from '../../components/realestate/OfficeSettings';
import {PageHeader, appName} from '../../components/platform/PageParts';
import {ApiError} from '../../lib/api';
import {fitTone, num} from '../../lib/scope';
import {
  addPastProject, decide, downloadExport, getInbox, getProfile, getSubmission, importCatalog, removePastProject,
  saveContext, saveProfile, saveRates, startReview, type CompanyProfile, type DecisionBody, type InboxRow, type NewComment,
  type Submission,
} from '../../lib/studio';
import {useUser} from '../../lib/auth';
import {useShellLang} from '../../lib/usePlatformLang';
import {LoadingBlock} from '../../components/platform/Loading';
import {byImportance, featureName} from '../../lib/features';

const STATUS_TONE: Record<string, string> = {
  submitted: 'intake', in_review: 'review', approved: 'approved', changes_requested: 'changes', declined: 'closed', withdrawn: 'closed',
};
const errorText = (e: unknown) => (e instanceof ApiError ? e.detail : String(e));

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

  if (!sub) return failure ? <p className="mk-card mk-error" role="alert">{failure}</p> : <LoadingBlock label={p.common.loading} lines={5} block={160} />;
  const spec = sub.spec, scope = sub.scope;
  const open = sub.status === 'in_review' || sub.status === 'submitted';
  const flagged = scope.feasibility.filter(x => x.status !== 'supported');
  // feasibility rows name a catalog id (or an off-catalog title): show the feature's name instead
  const featureLabel = (key: string) => { const hit = spec.features.find(x => x.catalog_id === key || x.title === key); return hit ? featureName(hit) : key; };
  const targets = (type: NewComment['target_type']) =>
    type === 'feature' ? spec.features.map(x => [x.id, featureName(x)] as const)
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
          <FeatureList features={spec.features} feasibility={scope.feasibility} />
        </section>

        <section className="mk-card">
          <h2 className="mk-card-title">{c.feasibility} · <bdi>{scope.feasibility.length}</bdi></h2>
          <p className="mk-meta-row"><span className="mk-badge mk-badge-approved">{L.feasibility.supported} · {scope.feasibility.length - flagged.length}</span></p>
          <ul className="mk-flist">
            {flagged.map(x => (
              <li key={x.feature_id}>
                <strong><bdi>{featureLabel(x.feature_id)}</bdi></strong>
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
  const {f, a, lang} = useShellLang();
  const c = f.company;
  const admin = profile.role === 'admin';
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [rates, setRates] = useState(profile.rates.map(x => ({...x, hourly_rate_sar: String(x.hourly_rate_sar)})));
  const [prof, setProf] = useState({min: String(profile.profile.minimum_project_sar), from: String(profile.profile.typical_timeline_weeks[0]), to: String(profile.profile.typical_timeline_weeks[1])});
  useEffect(() => { setRates(profile.rates.map(x => ({...x, hourly_rate_sar: String(x.hourly_rate_sar)}))); }, [profile.rates]);

  const run = async (work: () => Promise<unknown>, ok: string) => {
    try { await work(); setMsg({ok: true, text: ok}); reload(); }
    catch (e) { setMsg({ok: false, text: errorText(e)}); }
  };
  const upload = (file: File | undefined) => file && run(async () => {
    const r = await importCatalog(file); setMsg({ok: true, text: c.importDone(r.imported)});
  }, c.importDone(0)).then(() => undefined);
  const save = (e: FormEvent) => { e.preventDefault(); void run(() => saveRates(rates.map(x => ({role: x.role, hourly_rate_sar: Number(x.hourly_rate_sar)}))), c.ratesSaved); };
  const saveProf = (e: FormEvent) => {
    e.preventDefault();
    void run(() => saveProfile({minimum_project_sar: Number(prof.min), typical_timeline_weeks: [Number(prof.from), Number(prof.to)]}), a.saved);
  };
  const addProject = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget), form = e.currentTarget;
    const title = String(d.get('title')).trim();
    const id = `p-${Date.now().toString(36)}`;
    void run(async () => {
      await addPastProject({
        id, title, category: String(d.get('category')),
        features: String(d.get('features')).split(',').map(x => x.trim()).filter(Boolean),
        platforms: d.getAll('platforms').map(String),
        actual_hours: d.get('hours') ? Number(d.get('hours')) : null,
        duration_weeks: d.get('weeks') ? Number(d.get('weeks')) : null,
      });
      form.reset();
    }, a.saved);
  };
  const sampleCatalog = profile.catalog_source.startsWith('Sample');
  const pr = profile.profile;
  return (
    <section className="mk-onboarding">
      <div className="mk-section-head"><h2>{c.onboarding}</h2>{!admin && <p className="mk-note"><Icon name="user" size={14} />{a.adminOnly}</p>}</div>
      {msg && <p className={`mk-card ${msg.ok ? 'mk-ok' : 'mk-error'}`} role="status">{msg.text}</p>}
      <div className="mk-two">
        <section className="mk-card">
          <h2 className="mk-card-title">{c.catalog}{sampleCatalog && <span className="mk-badge mk-badge-review">{a.sample}</span>}</h2>
          <p><strong>{c.catalogCount(profile.catalog_count)}</strong></p>
          <p className="mk-muted">{sampleCatalog ? a.sampleNote : <>{c.source}: <bdi dir="ltr">{profile.catalog_source}</bdi></>}</p>
          {admin && (
            <label className="mk-btn mk-btn-ghost mk-btn-sm">
              <Icon name="plus" size={16} />{c.importCsv}
              <input type="file" accept=".csv,text/csv" hidden data-action="import-catalog" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          )}
          <p className="mk-note"><Icon name="layers" size={14} />{c.importHint}</p>
        </section>
        <section className="mk-card">
          <h2 className="mk-card-title">{c.rates}</h2>
          <form className="mk-rates" onSubmit={save}>
            {rates.map((x, i) => (
              <div key={x.role} className="mk-field-row">
                <span className="mk-label"><bdi dir="ltr">{x.role}</bdi></span>
                <label className="mk-field"><span className="mk-sr">{c.rate}</span>
                  <input type="number" min={1} dir="ltr" value={x.hourly_rate_sar} aria-label={`${x.role} ${c.rate}`} disabled={!admin}
                    onChange={e => setRates(rs => rs.map((y, j) => (j === i ? {...y, hourly_rate_sar: e.target.value} : y)))} />
                </label>
              </div>
            ))}
            {admin && <button type="submit" className="mk-btn mk-btn-ghost mk-btn-xs">{c.saveRates}</button>}
          </form>
        </section>
        <section className="mk-card">
          <h2 className="mk-card-title">{c.pastProjects} · <bdi>{profile.past_projects.length}</bdi></h2>
          <ul className="mk-flist">
            {profile.past_projects.map(x => (
              <li key={x.id}><strong><bdi>{x.title}</bdi></strong>
                <span className="mk-flist-tags">
                  {x.demo_data && <span className="mk-badge mk-badge-review">{a.sample}</span>}
                  {x.actual_hours && <span className="mk-badge"><bdi>{num(x.actual_hours, lang)}</bdi> h</span>}
                  {admin && <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={() => run(() => removePastProject(x.id), a.saved)}>{a.remove}</button>}
                </span>
              </li>
            ))}
          </ul>
          {admin && (
            <details>
              <summary className="mk-label">{a.addProject}</summary>
              <form className="mk-form" onSubmit={addProject}>
                <label className="mk-field"><span>{a.title}</span><input name="title" required maxLength={200} dir="auto" /></label>
                <div className="mk-field-row">
                  <label className="mk-field"><span>{a.category}</span>
                    <select name="category">{['ordering', 'booking', 'listings'].map(x => <option key={x} value={x}>{f.labels.category[x] ?? x}</option>)}</select></label>
                  <fieldset className="mk-field"><span>{a.platforms}</span>
                    <span className="mk-meta-row">{['ios', 'android', 'web'].map(x => <label key={x}><input type="checkbox" name="platforms" value={x} defaultChecked={x !== 'web'} /> {x}</label>)}</span></fieldset>
                </div>
                <label className="mk-field"><span>{a.features}</span><input name="features" dir="ltr" placeholder="phone_otp_login, menu_catalog, cart" /></label>
                <div className="mk-field-row">
                  <label className="mk-field"><span>{a.hours}</span><input name="hours" type="number" min={1} dir="ltr" /></label>
                  <label className="mk-field"><span>{a.weeks}</span><input name="weeks" type="number" min={1} dir="ltr" /></label>
                </div>
                <button type="submit" className="mk-btn mk-btn-ghost mk-btn-xs">{a.add}</button>
              </form>
            </details>
          )}
        </section>
        <section className="mk-card">
          <h2 className="mk-card-title">{a.profile}{pr.demo_data && <span className="mk-badge mk-badge-review">{a.sample}</span>}</h2>
          <form className="mk-rates" onSubmit={saveProf}>
            <dl className="mk-facts">
              <div><dt>{c.signedInAs}</dt><dd><bdi dir="ltr">{profile.reviewer}</bdi></dd></div>
              <div><dt>{a.studio}</dt><dd><bdi>{profile.name}</bdi> · <bdi dir="ltr">/start/{profile.slug}</bdi></dd></div>
            </dl>
            <label className="mk-field"><span>{a.minProject}</span>
              <input type="number" min={0} dir="ltr" value={prof.min} disabled={!admin} onChange={e => setProf(v => ({...v, min: e.target.value}))} /></label>
            <div className="mk-field-row">
              <label className="mk-field"><span>{a.timelineFrom}</span>
                <input type="number" min={1} dir="ltr" value={prof.from} disabled={!admin} onChange={e => setProf(v => ({...v, from: e.target.value}))} /></label>
              <label className="mk-field"><span>{a.timelineTo}</span>
                <input type="number" min={1} dir="ltr" value={prof.to} disabled={!admin} onChange={e => setProf(v => ({...v, to: e.target.value}))} /></label>
            </div>
            {admin && <button type="submit" className="mk-btn mk-btn-ghost mk-btn-xs">{a.saveProfile}</button>}
          </form>
        </section>
      </div>
    </section>
  );
}

/** One settings section of the dashboard: closed by default, opened by its summary or the setup guide. */
function Fold({id, title, icon, done, open, onToggle, children}: {
  id: string; title: string; icon: string; done: boolean; open: boolean; onToggle: (open: boolean) => void; children: ReactNode;
}) {
  return (
    <details className="mk-fold" id={id} open={open} onToggle={e => onToggle((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span className="mk-fold-icon"><Icon name={icon} size={18} /></span>
        <strong>{title}</strong>
        <span className={`mk-fold-state${done ? ' is-done' : ''}`}><Icon name={done ? 'check' : 'pen'} size={14} /></span>
        <span className="mk-fold-chevron" aria-hidden="true" />
      </summary>
      <div className="mk-fold-body">{children}</div>
    </details>
  );
}

/** The studio's client link (/start/<slug>): a client opens it, signs in or signs up, and starts a
 * project with this studio, priced with its catalog and with its AI context in the chat. */
function ClientLink({slug, accepted, onCopied}: {slug: string; accepted: boolean; onCopied?: () => void}) {
  const {a} = useShellLang();
  const [url, setUrl] = useState(`/start/${slug}`);
  const [copied, setCopied] = useState(false);
  useEffect(() => { setUrl(`${window.location.origin}/start/${slug}`); }, [slug]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); onCopied?.(); setTimeout(() => setCopied(false), 2000); }
    catch { /* clipboard blocked: the link is selectable */ }
  };
  return (
    <section className="mk-card mk-share mk-no-print" data-section="client-link">
      <div>
        <h2 className="mk-card-title"><Icon name="user" size={18} /> {a.share.title}</h2>
        <p className="mk-muted">{a.share.body}</p>
        {!accepted && <p className="mk-note"><Icon name="history" size={14} />{a.share.pendingNote}</p>}
      </div>
      <div className="mk-share-row">
        <input readOnly dir="ltr" value={url} aria-label={a.share.title} onFocus={e => e.currentTarget.select()} />
        <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="copy-link" onClick={copy}>
          <Icon name={copied ? 'check' : 'doc'} size={16} />{copied ? a.share.copied : a.share.copy}</button>
      </div>
    </section>
  );
}

function Company() {
  const {t, f, p, a, lang} = useShellLang();
  const c = f.company, L = f.labels;
  const {user} = useUser();
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [rows, setRows] = useState<InboxRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [failure, setFailure] = useState('');

  const load = useCallback(() => {
    getInbox().then(setRows).catch(e => setFailure(errorText(e)));
  }, []);
  const loadProfile = useCallback(() => { getProfile().then(setProfile).catch(e => setFailure(errorText(e))); }, []);
  useEffect(() => { load(); loadProfile(); }, [load, loadProfile]);

  const g = GUIDE_TEXT[lang];
  const [open, setOpen] = useState<string | null>(null);
  const [shared, setShared] = useState(false);
  const reviewRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (profile) setShared(window.localStorage.getItem(`mudrik.linkShared.${profile.slug}`) === '1'); }, [profile]);
  const markShared = () => { if (profile) window.localStorage.setItem(`mudrik.linkShared.${profile.slug}`, '1'); setShared(true); };
  const openSection = (target: string) => {
    setOpen(target);
    setTimeout(() => document.getElementById(target)?.scrollIntoView({behavior: 'smooth', block: 'start'}), 60);
  };
  const choose = (id: string) => {
    setSelected(id);
    setTimeout(() => reviewRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'}), 80);
  };

  const count = (s: string) => rows.filter(r => r.status === s).length;
  const stats: [string, string, number][] = [
    ['doc', c.pending, count('submitted')], ['eye', c.inReview, count('in_review')],
    ['check', c.approved, count('approved')], ['history', c.changes, count('changes_requested')],
  ];
  const office = profile?.sector === 'real_estate';
  const ctxDone = !!profile && !!(profile.context.summary && profile.context.can_do.length);
  const steps: SetupStep[] = !profile ? [] : [
    {key: 'context', ...g.setup.items.context, done: ctxDone, target: 'set-ai'},
    ...(office ? [
      {key: 'fee', ...g.setup.items.fee, done: !!profile.settings?.design_fee, target: 'set-office'},
    ] : [
      {key: 'catalog', ...g.setup.items.catalog, done: profile.catalog_count > 0 && !profile.catalog_source.startsWith('Sample'), target: 'set-catalog'},
      {key: 'past', ...g.setup.items.past, done: profile.past_projects.some(x => !x.demo_data), target: 'set-catalog'},
    ]),
    {key: 'link', ...g.setup.items.link, done: shared, target: 'set-link'},
  ];
  const fold = (id: string) => ({open: open === id, onToggle: (o: boolean) => setOpen(o ? id : (open === id ? null : open))});

  return (
    <div className="mk-page mk-company">
      <PageHeader title={profile?.name || t.nav.company} subtitle={c.signedInAs + ' ' + (user?.email ?? '')} actions={profile && (
        <span className="mk-badge" data-sector={profile.sector}>
          <Icon name={profile.sector === 'real_estate' ? 'building' : 'phone'} size={14} /> {a.reg.sectors[profile.sector]}</span>
      )} />
      {failure && <p className="mk-card mk-error" role="alert">{failure}</p>}
      {profile && profile.status !== 'approved' && (
        <section className="mk-card mk-status-banner" data-tone={profile.status} data-section="studio-status">
          <span className="mk-feature-icon"><Icon name={profile.status === 'pending' ? 'history' : 'close'} size={22} /></span>
          <div>
            <h2>{profile.status === 'pending' ? a.pending.title : a.pending.rejected}</h2>
            <p className="mk-muted">{profile.status === 'pending' ? a.pending.body : a.pending.rejectedBody}</p>
            {profile.status === 'rejected' && profile.review?.reason && <p><strong>{a.pending.reason}:</strong> <bdi>{profile.review.reason}</bdi></p>}
          </div>
        </section>
      )}

      {profile && <SetupGuide steps={steps} onOpen={openSection} />}

      <section className="mk-card mk-inbox mk-no-print" data-section="inbox">
        <div className="mk-card-head">
          <h2 className="mk-card-title"><Icon name="doc" size={18} />{g.inbox.title} <span className="mk-count">{rows.length}</span></h2>
          <ul className="mk-stat-chips">
            {stats.map(([icon, label, n]) => (
              <li key={label} data-zero={n === 0 || undefined}><Icon name={icon} size={14} />{label} <strong><bdi>{n}</bdi></strong></li>
            ))}
          </ul>
        </div>
        <div className="mk-table" role="table" aria-label={c.inbox}>
          <div role="row" className="mk-table-head">{c.cols.map(col => <span role="columnheader" key={col}>{col}</span>)}</div>
          {rows.length === 0 ? (
            <div role="row" className="mk-table-empty">
              <span role="cell">
                <Icon name="doc" size={26} />
                <strong>{g.inbox.empty}</strong>
                <small>{g.inbox.emptyBody}</small>
                {profile && <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" onClick={() => openSection('set-link')}>{g.setup.items.link.title}</button>}
              </span>
            </div>
          ) : rows.map(row => (
            <button key={row.id} type="button" role="row" className="mk-row-btn" aria-pressed={selected === row.id} data-status={row.status} onClick={() => choose(row.id)}>
              <span role="cell"><strong><bdi>{row.app_name || p.projects.unnamed}</bdi></strong>
                <small><bdi>v{row.version}</bdi> · <bdi>{num(row.estimate.sar_min, lang)}–{num(row.estimate.sar_max, lang)}</bdi> {f.proposal.sar}</small></span>
              <span role="cell"><span className={`mk-badge mk-badge-${fitTone(row.budget_fit)}`}>{L.fit[row.budget_fit] ?? row.budget_fit}</span></span>
              <span role="cell" className="mk-row-flags"><Icon name="layers" size={14} /><bdi>{c.flags(row.risk_flags)}</bdi></span>
              <span role="cell" className="mk-row-wait"><Icon name="history" size={14} /><bdi>{c.days(row.days_waiting)}</bdi></span>
              <span role="cell"><span className={`mk-badge mk-badge-${STATUS_TONE[row.status]}`}>{c.statusLabel[row.status]}</span></span>
            </button>
          ))}
        </div>
        {rows.length > 0 && !selected && <p className="mk-note mk-inbox-hint"><Icon name="arrow" size={14} />{g.inbox.pick}</p>}
      </section>

      <section className="mk-review" ref={reviewRef}>
        {selected && (rows.find(x => x.id === selected)?.sector === 'real_estate'
          ? <OfficeReview key={selected} id={selected} onChanged={load} />
          : <Review key={selected} id={selected} onChanged={load} />)}
      </section>

      {profile && (
        <section className="mk-settings mk-no-print" aria-label={g.setup.sections}>
          <h2 className="mk-section-title">{g.setup.sections}</h2>
          <Fold id="set-ai" title={a.ctx.title} icon="spark" done={ctxDone} {...fold('set-ai')}>
            <ContextEditor value={profile.context} editable={profile.role === 'admin'}
              onSave={async v => { await saveContext(v); loadProfile(); }} />
          </Fold>
          {office ? (
            <Fold id="set-office" title={g.setup.items.fee.title} icon="settings" done={!!profile.settings?.design_fee} {...fold('set-office')}>
              <OfficeSettings profile={profile} reload={loadProfile} />
            </Fold>
          ) : (
            <Fold id="set-catalog" title={c.onboarding} icon="layers" done={steps.filter(x => x.target === 'set-catalog').every(x => x.done)} {...fold('set-catalog')}>
              <Onboarding profile={profile} reload={loadProfile} />
            </Fold>
          )}
          <Fold id="set-link" title={a.share.title} icon="user" done={shared} {...fold('set-link')}>
            <ClientLink slug={profile.slug} accepted={profile.status === 'approved'} onCopied={markShared} />
          </Fold>
        </section>
      )}
    </div>
  );
}

export default function CompanyPage() {
  return <AppShell active="company" requires="studio"><Company /></AppShell>;
}
