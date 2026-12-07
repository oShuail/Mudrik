'use client';
// Sign-in page. 6.3: studios sign in for real (POST /auth/login, accounts set on the server) and land on
// their dashboard. Clients need no account in this version: their project id is the key, so the client
// tab sends nothing and says so.
import {useEffect, useState, type FormEvent} from 'react';
import {ApiError} from '../../lib/api';
import {demoLoginAvailable, signIn} from '../../lib/studio';
import Icon from '../../components/platform/Icon';
import Logo from '../../components/platform/Logo';
import {usePlatformLang} from '../../lib/usePlatformLang';

export default function LoginPage() {
  const {lang, dir, t, f, toggle} = usePlatformLang();
  const l = f.login;
  const [role, setRole] = useState<'client' | 'studio'>('client');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const [demo, setDemo] = useState(false);
  useEffect(() => { void demoLoginAvailable().then(setDemo); }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true); setWrong('');
    if (role === 'client') return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    try { await signIn(String(data.get('email')), String(data.get('password'))); window.location.href = '/company'; }
    catch (err) { setWrong(err instanceof ApiError && err.status === 401 ? l.wrong : String(err instanceof ApiError ? err.detail : err)); }
    finally { setBusy(false); }
  }

  return (
    <div className="mk mk-login" dir={dir} lang={lang}>
      <header className="mk-login-top">
        <a href="/" aria-label={l.back}><Logo size={32} /></a>
        <button type="button" className="mk-chip" onClick={toggle} lang={lang === 'ar' ? 'en' : 'ar'}>
          <Icon name="globe" size={16} />{t.toLang}
        </button>
      </header>
      <main className="mk-login-main">
        <section className="mk-login-brand" aria-hidden="true">
          <div className="mk-login-orb" />
          <Logo size={56} />
          <p className="mk-login-side">{l.side}</p>
          <ul>
            {l.sidePoints.map(x => <li key={x}><span><Icon name="check" size={14} /></span>{x}</li>)}
          </ul>
        </section>
        <section className="mk-card mk-login-card">
          <h1>{l.title}</h1>
          <p className="mk-muted">{l.subtitle}</p>
          <div className="mk-segment mk-login-role" role="group" aria-label={`${l.client} / ${l.studio}`}>
            <button type="button" aria-pressed={role === 'client'} onClick={() => { setRole('client'); setTried(false); setWrong(''); }}><Icon name="user" size={16} /><span>{l.client}</span></button>
            <button type="button" aria-pressed={role === 'studio'} onClick={() => { setRole('studio'); setTried(false); setWrong(''); }}><Icon name="building" size={16} /><span>{l.studio}</span></button>
          </div>
          <form className="mk-form" onSubmit={submit} noValidate={role === 'client'}>
            <label>
              <span>{l.email}</span>
              <input type="email" name="email" required={role === 'studio'} autoComplete="username" dir="ltr" placeholder={l.emailPh} />
            </label>
            <label>
              <span>{l.password}</span>
              <input type="password" name="password" required={role === 'studio'} autoComplete="current-password" dir="ltr" placeholder="••••••••" />
            </label>
            <span className="mk-form-row"><span className="mk-link mk-link-off" aria-disabled="true">{l.forgot}</span></span>
            <button type="submit" className="mk-btn mk-btn-primary" disabled={busy}>{busy ? l.signingIn : l.submit}</button>
            <p role="status" className={tried && (role === 'client' || wrong) ? 'mk-login-warn' : 'mk-sr'}>
              {tried ? (role === 'client' ? l.clientNoAccount : wrong) : ''}</p>
          </form>
          <p className="mk-or"><span>{l.or}</span></p>
          <a className="mk-btn mk-btn-ghost" data-action="guest" href={role === 'client' ? '/projects' : '/company'}>
            <Icon name={role === 'client' ? 'folder' : 'dashboard'} size={18} />{role === 'client' ? l.guest : l.guestStudio}
          </a>
          <p className="mk-note"><Icon name="layers" size={14} />{role === 'studio' ? l.studioNote : l.clientNoAccount}</p>
          {role === 'studio' && demo && <p className="mk-note"><Icon name="user" size={14} /><bdi dir="ltr">{f.company.demoHint}</bdi></p>}
        </section>
      </main>
    </div>
  );
}
