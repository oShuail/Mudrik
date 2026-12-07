'use client';
// A company applies to join Mudrik: company details, ONE sector (an app development company or an
// engineering design office for villas), and the company's first admin account. The application is
// "pending" until a Mudrik admin accepts it (/admin); meanwhile the admin can sign in and set up.
import {useState, type FormEvent} from 'react';
import Icon from '../../components/platform/Icon';
import Logo from '../../components/platform/Logo';
import {AuthFailure, applyCompany} from '../../lib/auth';
import {usePlatformLang} from '../../lib/usePlatformLang';

const SECTORS = [{id: 'app_maker', icon: 'phone', open: true}, {id: 'real_estate', icon: 'building', open: true}] as const;
const toSlug = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63);

export default function RegisterCompanyPage() {
  const {lang, dir, t, f, a, toggle} = usePlatformLang();
  const r = a.reg;
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const v = (k: string) => String(d.get(k) ?? '').trim();
    setBusy(true); setError('');
    try {
      await applyCompany({
        company_name: v('company_name'), slug, sector: d.get('sector') === 'real_estate' ? 'real_estate' : 'app_maker', admin_name: v('admin_name'),
        admin_email: v('admin_email'), password: String(d.get('password') ?? ''), phone: v('phone'), website: v('website'),
        commercial_registration: v('cr'), description: v('description'),
      });
      window.location.assign('/company');
    } catch (err) {
      setError(err instanceof AuthFailure ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <div className="mk mk-login" dir={dir} lang={lang}>
      <header className="mk-login-top">
        <a href="/" aria-label={f.login.back}><Logo size={32} /></a>
        <button type="button" className="mk-chip" onClick={toggle} lang={lang === 'ar' ? 'en' : 'ar'}>
          <Icon name="globe" size={16} />{t.toLang}
        </button>
      </header>
      <main className="mk-login-main mk-register-main">
        <section className="mk-card mk-login-card mk-register-card">
          <h1>{r.title}</h1>
          <p className="mk-muted">{r.body}</p>
          <form className="mk-form" onSubmit={submit}>
            <fieldset className="mk-register-group">
              <legend>{r.sector}</legend>
              <div className="mk-sector-pick" role="radiogroup" aria-label={r.sector}>
                {SECTORS.map(s => (
                  <label key={s.id} className="mk-sector-option" data-disabled={!s.open || undefined}>
                    <input type="radio" name="sector" value={s.id} defaultChecked={s.id === 'app_maker'} disabled={!s.open} />
                    <span className="mk-feature-icon"><Icon name={s.icon} size={20} /></span>
                    <span><strong>{r.sectors[s.id]}</strong>{!s.open && <span className="mk-badge">{r.soon}</span>}
                      <small>{r.sectorBody[s.id]}</small></span>
                  </label>
                ))}
              </div>
              <p className="mk-note"><Icon name="layers" size={14} />{r.sectorHint}</p>
            </fieldset>

            <fieldset className="mk-register-group">
              <legend>{r.company}</legend>
              <label><span>{r.companyName}</span>
                <input name="company_name" required minLength={2} maxLength={200} dir="auto" autoComplete="organization"
                  onChange={e => { if (!slugEdited) setSlug(toSlug(e.target.value)); }} /></label>
              <label><span>{r.slug}</span>
                <input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}" dir="ltr" value={slug} placeholder="my-studio"
                  onChange={e => { setSlugEdited(true); setSlug(e.target.value.toLowerCase()); }} />
                <small className="mk-muted"><bdi dir="ltr">/start/{slug || 'my-studio'}</bdi> · {r.slugHint}</small></label>
              <div className="mk-field-row">
                <label><span>{r.cr} <small>({r.optional})</small></span><input name="cr" dir="ltr" inputMode="numeric" maxLength={40} /></label>
                <label><span>{r.phone} <small>({r.optional})</small></span><input name="phone" type="tel" dir="ltr" maxLength={40} /></label>
              </div>
              <label><span>{r.website} <small>({r.optional})</small></span><input name="website" type="url" dir="ltr" placeholder="https://" maxLength={300} /></label>
              <label><span>{r.about} <small>({r.optional})</small></span><textarea name="description" rows={3} maxLength={2000} dir="auto" /></label>
            </fieldset>

            <fieldset className="mk-register-group">
              <legend>{r.admin}</legend>
              <label><span>{r.adminName}</span><input name="admin_name" required maxLength={200} dir="auto" autoComplete="name" /></label>
              <label><span>{a.email}</span><input name="admin_email" type="email" required dir="ltr" autoComplete="email" placeholder={a.emailPh} /></label>
              <label><span>{a.password}</span><input name="password" type="password" required minLength={8} dir="ltr" autoComplete="new-password" placeholder={a.passwordHint} /></label>
            </fieldset>

            <button type="submit" className="mk-btn mk-btn-primary" disabled={busy}>{busy ? a.busy : r.submit}</button>
            {error && <p role="alert" className="mk-login-warn">{error}</p>}
          </form>
          <p className="mk-or"><span>{r.haveAccount}</span></p>
          <a className="mk-btn mk-btn-ghost" href="/login"><Icon name="user" size={18} />{a.signIn}</a>
        </section>
      </main>
    </div>
  );
}
