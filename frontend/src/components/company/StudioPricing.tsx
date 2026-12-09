'use client';
// An app studio's catalog (CSV import), hourly rates and project settings: every project is priced from them.
import {useEffect, useState, type FormEvent} from 'react';
import Icon from '../platform/Icon';
import {ApiError} from '../../lib/api';
import {importCatalog, saveProfile, saveRates, type CompanyProfile} from '../../lib/studio';
import {useShellLang} from '../../lib/usePlatformLang';

const errorText = (e: unknown) => (e instanceof ApiError ? e.detail : String(e));

export default function StudioPricing({profile, reload}: {profile: CompanyProfile; reload: () => void}) {
  const {f, a} = useShellLang();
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
  const sampleCatalog = profile.catalog_source.startsWith('Sample');
  const pr = profile.profile;
  return (
    <section className="mk-onboarding">
      {!admin && <p className="mk-note"><Icon name="user" size={14} />{a.adminOnly}</p>}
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

