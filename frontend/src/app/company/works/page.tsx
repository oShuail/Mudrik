'use client';
// The company's own work. A design office: villas it designed (look, floors, areas, a photo); clients see
// them on the link page and a new brief starts in the office's main look with its closest villas shown.
// An app studio: apps it delivered (past projects, picked from its catalog); new requests are compared
// with them to estimate hours.
import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import CompanyFrame, {errorText} from '../../../components/company/CompanyFrame';
import VillaFacade from '../../../components/company/VillaFacade';
import VillaCard from '../../../components/company/VillaCard';
import Icon from '../../../components/platform/Icon';
import {EmptyState} from '../../../components/platform/PageParts';
import {LoadingBlock} from '../../../components/platform/Loading';
import {COMPANY_TEXT} from '../../../lib/companyText';
import {num} from '../../../lib/scope';
import {
  addPastProject, getCatalog, getWorks, removePastProject, removeWork, saveWork, uploadWorkImage,
  type CatalogRow, type CompanyProfile, type VillaWork,
} from '../../../lib/studio';
import {useShellLang} from '../../../lib/usePlatformLang';

type Msg = {ok: boolean; text: string} | null;

function How({profile}: {profile: CompanyProfile}) {
  const {lang} = useShellLang();
  const w = COMPANY_TEXT[lang].works;
  return (
    <aside className="mk-card mk-how-card">
      <h2 className="mk-card-title"><Icon name="spark" size={18} />{w.how}</h2>
      <ol>{w.howItems[profile.sector].map(x => <li key={x}>{x}</li>)}</ol>
    </aside>
  );
}

// ---- design office: villas ------------------------------------------------------------------------
const EMPTY: Partial<VillaWork> = {title: '', district: '', city: 'الرياض', status: 'completed', style: 'modern', floors: 2,
  built_area_m2: undefined, plot_area_m2: null, bedrooms: null, year: null, build_cost_sar: null, extras: [], description: ''};

function VillaForm({initial, onDone, onCancel}: {initial: Partial<VillaWork>; onDone: (w: VillaWork, photo?: File) => Promise<void>; onCancel: () => void}) {
  const {lang} = useShellLang();
  const w = COMPANY_TEXT[lang].works;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const n = (k: string) => (String(d.get(k) ?? '').trim() ? Number(d.get(k)) : null);
    const body = {
      title: String(d.get('title')).trim(), district: String(d.get('district')).trim(), city: String(d.get('city')).trim() || 'الرياض',
      year: n('year'), status: String(d.get('status')), style: String(d.get('style')), floors: Number(d.get('floors')),
      plot_area_m2: n('plot'), built_area_m2: Number(d.get('built')), bedrooms: n('bedrooms'), build_cost_sar: n('cost'),
      extras: String(d.get('extras') ?? '').split('\n').map(x => x.trim()).filter(Boolean), description: String(d.get('description')).trim(),
    } as Partial<VillaWork>;
    const photo = (d.get('photo') as File | null);
    setBusy(true); setError('');
    try { await onDone(body as VillaWork, photo && photo.size ? photo : undefined); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  };
  return (
    <form className="mk-card mk-form mk-work-form" onSubmit={submit} data-section="work-form">
      <div className="mk-field-row">
        <label className="mk-field"><span>{w.f.title}</span><input name="title" required maxLength={120} dir="auto" defaultValue={initial.title} /></label>
        <label className="mk-field"><span>{w.f.district}</span><input name="district" maxLength={60} dir="auto" defaultValue={initial.district} /></label>
        <label className="mk-field"><span>{w.f.city}</span><input name="city" maxLength={40} dir="auto" defaultValue={initial.city} /></label>
      </div>
      <fieldset className="mk-field"><span>{w.f.style}</span>
        <div className="mk-style-pick">
          {(['modern', 'najdi', 'classic'] as const).map(s => (
            <label key={s}><input type="radio" name="style" value={s} defaultChecked={(initial.style ?? 'modern') === s} />
              <VillaFacade style={s} floors={2} className="mk-style-pick-art" /><span>{w.styles[s]}</span></label>
          ))}
        </div>
      </fieldset>
      <div className="mk-field-row">
        <label className="mk-field"><span>{w.f.floors}</span>
          <select name="floors" defaultValue={initial.floors ?? 2}>{[1, 2, 3, 4].map(x => <option key={x} value={x}>{w.floorsN(x)}</option>)}</select></label>
        <label className="mk-field"><span>{w.f.built}</span><input name="built" type="number" min={1} required dir="ltr" defaultValue={initial.built_area_m2 ?? ''} /></label>
        <label className="mk-field"><span>{w.f.plot}</span><input name="plot" type="number" min={1} dir="ltr" defaultValue={initial.plot_area_m2 ?? ''} /></label>
        <label className="mk-field"><span>{w.f.bedrooms}</span><input name="bedrooms" type="number" min={0} max={20} dir="ltr" defaultValue={initial.bedrooms ?? ''} /></label>
      </div>
      <div className="mk-field-row">
        <label className="mk-field"><span>{w.f.status}</span>
          <select name="status" defaultValue={initial.status ?? 'completed'}>{Object.entries(w.statuses).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="mk-field"><span>{w.f.year}</span><input name="year" type="number" min={1980} max={2100} dir="ltr" defaultValue={initial.year ?? ''} /></label>
        <label className="mk-field"><span>{w.f.cost}</span><input name="cost" type="number" min={1} dir="ltr" defaultValue={initial.build_cost_sar ?? ''} /></label>
      </div>
      <div className="mk-field-row">
        <label className="mk-field"><span>{w.f.extras}</span><textarea name="extras" rows={3} dir="auto" defaultValue={(initial.extras ?? []).join('\n')} /></label>
        <label className="mk-field"><span>{w.f.description}</span><textarea name="description" rows={3} maxLength={600} dir="auto" defaultValue={initial.description} /></label>
      </div>
      <label className="mk-btn mk-btn-ghost mk-btn-sm mk-file-btn"><Icon name="plus" size={16} />{initial.has_image ? w.changePhoto : w.addPhoto}
        <input type="file" name="photo" accept="image/png,image/jpeg,image/webp" hidden /></label>
      {error && <p className="mk-login-warn" role="alert">{error}</p>}
      <div className="mk-row-actions">
        <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" data-action="save-work" disabled={busy}>{w.save}</button>
        <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" onClick={onCancel}>{w.cancel}</button>
      </div>
    </form>
  );
}

function Villas({profile}: {profile: CompanyProfile}) {
  const {lang} = useShellLang();
  const w = COMPANY_TEXT[lang].works;
  const admin = profile.role === 'admin';
  const [works, setWorks] = useState<VillaWork[] | null>(null);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [bust, setBust] = useState('');
  const formRef = useRef<HTMLDivElement>(null);
  const load = () => getWorks().then(setWorks).catch(e => setMsg({ok: false, text: errorText(e)}));
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (editing) setTimeout(() => formRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'}), 60); }, [editing]);
  const main = useMemo(() => {
    const c: Record<string, number> = {};
    (works ?? []).forEach(x => { c[x.style] = (c[x.style] ?? 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [works]);
  if (!works) return <LoadingBlock />;

  const done = async (body: VillaWork, photo?: File, id?: string) => {
    const saved = await saveWork(body, id);
    if (photo) { await uploadWorkImage(saved.id, photo); setBust(String(Date.now())); }
    setEditing(null); setMsg({ok: true, text: w.saved}); await load();
  };
  const remove = async (id: string) => {
    try { await removeWork(id); setMsg({ok: true, text: w.removed}); await load(); }
    catch (e) { setMsg({ok: false, text: errorText(e)}); }
  };
  const current = editing && editing !== 'new' ? works.find(x => x.id === editing) : null;

  return (
    <div className="mk-works-layout">
      <div className="mk-works-main">
        <div className="mk-toolbar">
          {main && <span className="mk-badge mk-badge-intake"><Icon name="spark" size={12} /> {w.mainStyle}: {w.styles[main]}</span>}
          {admin && editing === null && <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="add-work" onClick={() => setEditing('new')}><Icon name="plus" size={16} />{w.add}</button>}
        </div>
        {msg && <p className={`mk-toast ${msg.ok ? 'mk-ok' : 'mk-error'}`} role="status">{msg.text}</p>}
        {editing && (
          <div ref={formRef}>
            <VillaForm key={editing} initial={current ?? EMPTY} onCancel={() => setEditing(null)}
              onDone={(b, photo) => done(b, photo, current?.id)} />
          </div>
        )}
        {works.length === 0 && !editing ? (
          <EmptyState icon="building" title={w.empty.real_estate} body={w.emptyBody.real_estate}>
            {admin && <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" onClick={() => setEditing('new')}>{w.add}</button>}
          </EmptyState>
        ) : (
          <div className="mk-works-grid" data-section="works">
            {works.map(x => (
              <VillaCard key={x.id} work={x} slug={profile.slug} bust={bust}>
                {x.demo_data && <span className="mk-badge mk-badge-review">{w.sample}</span>}
                {admin && (
                  <div className="mk-row-actions">
                    <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={() => setEditing(x.id)}><Icon name="pen" size={13} />{w.edit}</button>
                    <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={() => remove(x.id)}>{w.remove}</button>
                  </div>
                )}
              </VillaCard>
            ))}
          </div>
        )}
      </div>
      <How profile={profile} />
    </div>
  );
}

// ---- app studio: delivered apps -------------------------------------------------------------------
function Apps({profile, reload}: {profile: CompanyProfile; reload: () => void}) {
  const {lang, f, a} = useShellLang();
  const w = COMPANY_TEXT[lang].works;
  const admin = profile.role === 'admin';
  const [adding, setAdding] = useState(false);
  const [catalog, setCatalog] = useState<CatalogRow[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => { if (adding && catalog.length === 0) getCatalog().then(setCatalog).catch(() => setCatalog([])); }, [adding, catalog.length]);
  const names = useMemo(() => Object.fromEntries(catalog.map(c => [c.id, c.name])), [catalog]);
  useEffect(() => { getCatalog().then(setCatalog).catch(() => undefined); }, []);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    try {
      await addPastProject({
        id: `p-${Date.now().toString(36)}`, title: String(d.get('title')).trim(), category: String(d.get('category')),
        description: String(d.get('description') ?? '').trim(), features: [...picked], platforms: d.getAll('platforms').map(String),
        actual_hours: d.get('hours') ? Number(d.get('hours')) : null, duration_weeks: d.get('weeks') ? Number(d.get('weeks')) : null,
      });
      setAdding(false); setPicked(new Set()); setMsg({ok: true, text: w.saved}); reload();
    } catch (err) { setMsg({ok: false, text: errorText(err)}); }
  };
  const remove = async (id: string) => {
    try { await removePastProject(id); setMsg({ok: true, text: w.removed}); reload(); }
    catch (err) { setMsg({ok: false, text: errorText(err)}); }
  };
  const list = profile.past_projects;
  const shownCatalog = catalog.filter(c => !filter.trim() || `${c.name} ${c.id}`.toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <div className="mk-works-layout">
      <div className="mk-works-main">
        <div className="mk-toolbar">
          <span />
          {admin && !adding && <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="add-work" onClick={() => setAdding(true)}><Icon name="plus" size={16} />{w.add}</button>}
        </div>
        {msg && <p className={`mk-toast ${msg.ok ? 'mk-ok' : 'mk-error'}`} role="status">{msg.text}</p>}
        {adding && (
          <form className="mk-card mk-form mk-work-form" onSubmit={submit} data-section="work-form">
            <div className="mk-field-row">
              <label className="mk-field"><span>{w.f.title}</span><input name="title" required maxLength={200} dir="auto" /></label>
              <label className="mk-field"><span>{w.f.category}</span>
                <select name="category">{['ordering', 'booking', 'listings'].map(x => <option key={x} value={x}>{f.labels.category[x] ?? x}</option>)}</select></label>
            </div>
            <label className="mk-field"><span>{w.f.description}</span><textarea name="description" rows={2} dir="auto" /></label>
            <div className="mk-field-row">
              <fieldset className="mk-field"><span>{w.f.platforms}</span>
                <span className="mk-meta-row">{['ios', 'android', 'web'].map(x => <label key={x}><input type="checkbox" name="platforms" value={x} defaultChecked={x !== 'web'} /> {x}</label>)}</span></fieldset>
              <label className="mk-field"><span>{w.f.weeks}</span><input name="weeks" type="number" min={1} dir="ltr" /></label>
              <label className="mk-field"><span>{w.f.hours}</span><input name="hours" type="number" min={1} dir="ltr" /></label>
            </div>
            <fieldset className="mk-field"><span>{w.f.features} · <bdi>{w.f.picked(picked.size)}</bdi></span>
              <label className="mk-search"><Icon name="search" size={16} /><input type="search" value={filter} placeholder={w.f.pick} onChange={e => setFilter(e.target.value)} /></label>
              <div className="mk-feature-pick">
                {shownCatalog.map(c => (
                  <label key={c.id} data-on={picked.has(c.id) || undefined}>
                    <input type="checkbox" checked={picked.has(c.id)} onChange={() => setPicked(s => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })} />
                    <bdi>{c.name}</bdi>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mk-row-actions">
              <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" data-action="save-work" disabled={picked.size === 0}>{w.save}</button>
              <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" onClick={() => setAdding(false)}>{w.cancel}</button>
            </div>
          </form>
        )}
        {list.length === 0 && !adding ? (
          <EmptyState icon="phone" title={w.empty.app_maker} body={w.emptyBody.app_maker} />
        ) : (
          <div className="mk-works-grid mk-apps-grid" data-section="works">
            {list.map(p => (
              <article key={p.id} className="mk-card mk-work mk-app-work">
                <div className="mk-app-work-head">
                  <span className="mk-feature-icon"><Icon name="phone" size={20} /></span>
                  <div><h3><bdi>{p.title}</bdi></h3>
                    <p className="mk-muted">{f.labels.category[p.category] ?? p.category} · <bdi dir="ltr">{p.platforms.join(' · ')}</bdi></p></div>
                </div>
                {p.description && p.description !== p.title && <p className="mk-work-desc"><bdi>{p.description}</bdi></p>}
                <ul className="mk-work-facts">
                  <li>{w.featuresN(p.features.length)}</li>
                  {p.duration_weeks && <li>{w.weeksN(p.duration_weeks)}</li>}
                  {p.actual_hours && <li><bdi>{num(p.actual_hours, lang)}</bdi> {lang === 'ar' ? 'ساعة' : 'h'}</li>}
                </ul>
                <p className="mk-work-extras">{p.features.slice(0, 6).map(x => <span key={x}><bdi>{names[x] ?? x}</bdi></span>)}
                  {p.features.length > 6 && <span>+{p.features.length - 6}</span>}</p>
                <div className="mk-row-actions">
                  {p.demo_data && <span className="mk-badge mk-badge-review">{a.sample}</span>}
                  {admin && <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={() => remove(p.id)}>{w.remove}</button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <How profile={profile} />
    </div>
  );
}

export default function WorksPage() {
  return (
    <CompanyFrame active="companyWorks" page="works">
      {({profile, reload}) => (profile.sector === 'real_estate' ? <Villas profile={profile} /> : <Apps profile={profile} reload={reload} />)}
    </CompanyFrame>
  );
}
