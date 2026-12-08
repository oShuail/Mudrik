'use client';
// Sign-in and client sign-up form (6.3 real accounts). Clients and studios share the sign-in form;
// the account decides where you land. Companies register at /register-company.
import {useState, type FormEvent} from 'react';
import {useSearchParams} from 'next/navigation';
import Icon from './Icon';
import Logo from './Logo';
import {AuthFailure, homeFor, safeNext, signIn, signUp} from '../../lib/auth';
import {usePlatformLang} from '../../lib/usePlatformLang';

export default function AuthForm({mode}: {mode: 'signin' | 'signup'}) {
  const {lang, dir, t, f, a, toggle} = usePlatformLang();
  const l = f.login;
  const next = safeNext(useSearchParams().get('next'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try {
      const email = String(data.get('email')), password = String(data.get('password'));
      const user = mode === 'signin' ? await signIn(email, password) : await signUp(email, password, String(data.get('name') ?? ''));
      window.location.assign(next ?? homeFor(user));
    } catch (err) {
      setError(err instanceof AuthFailure && err.status === 401 ? a.wrong : err instanceof Error ? err.message : String(err));
    } finally { setBusy(false); }
  }
  const other = mode === 'signin' ? '/signup' : '/login';
  const keepNext = next ? `?next=${encodeURIComponent(next)}` : '';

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
          <ul>{l.sidePoints.map(x => <li key={x}><span><Icon name="check" size={14} /></span>{x}</li>)}</ul>
        </section>
        <section className="mk-card mk-login-card">
          <h1>{mode === 'signin' ? a.signInTitle : a.signUpTitle}</h1>
          <p className="mk-muted">{mode === 'signin' ? a.signInBody : a.signUpBody}</p>
          <form className="mk-form" onSubmit={submit}>
            {mode === 'signup' && (
              <label><span>{a.name}</span><input name="name" autoComplete="name" dir="auto" /></label>
            )}
            <label><span>{a.email}</span>
              <input type="email" name="email" required autoComplete={mode === 'signin' ? 'username' : 'email'} dir="ltr" placeholder={a.emailPh} /></label>
            <label><span>{a.password}</span>
              <input type="password" name="password" required minLength={mode === 'signup' ? 8 : 1} dir="ltr"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} placeholder={mode === 'signup' ? a.passwordHint : ''} /></label>
            <button type="submit" className="mk-btn mk-btn-primary" disabled={busy}>{busy ? a.busy : mode === 'signin' ? a.signIn : a.signUp}</button>
            {error && <p role="alert" className="mk-login-warn">{error}</p>}
          </form>
          <p className="mk-or"><span>{mode === 'signin' ? a.noAccount : a.haveAccount}</span></p>
          <a className="mk-btn mk-btn-ghost" href={other + keepNext}>
            <Icon name={mode === 'signin' ? 'plus' : 'user'} size={18} />{mode === 'signin' ? a.signUp : a.signIn}
          </a>
          <p className="mk-note mk-note-center"><Icon name="building" size={14} />{a.studioNote} <a href="/register-company" data-action="register-company">{a.registerLink}</a></p>
        </section>
      </main>
    </div>
  );
}

