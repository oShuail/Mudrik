'use client';
// Platform language (ar RTL / en LTR), kept in localStorage so it follows the user across pages.
// It sets lang/dir on the platform document only; the prototype iframe has its own document and
// keeps the direction of the client's App Spec. AppShell provides it to its pages (useShellLang).
import {createContext, useCallback, useContext, useEffect, useState} from 'react';
import {PLATFORM_TEXT, type PlatformLang} from './platformText';
import {PAGE_TEXT} from './pageText';
import {FLOW_TEXT} from './flowText';
import {ACCOUNT_TEXT} from './accountText';

const KEY = 'mudrik.platform.lang';

export function usePlatformLang() {
  const [lang, setLangState] = useState<PlatformLang>('ar');

  useEffect(() => {
    const saved = window.localStorage.getItem(KEY);
    if (saved === 'ar' || saved === 'en') setLangState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const setLang = useCallback((next: PlatformLang) => {
    window.localStorage.setItem(KEY, next);
    setLangState(next);
  }, []);
  const toggle = useCallback(() => setLangState(l => {
    const next: PlatformLang = l === 'ar' ? 'en' : 'ar';
    window.localStorage.setItem(KEY, next);
    return next;
  }), []);

  return {lang, dir: lang === 'ar' ? 'rtl' : 'ltr', t: PLATFORM_TEXT[lang], p: PAGE_TEXT[lang], f: FLOW_TEXT[lang], a: ACCOUNT_TEXT[lang], toggle, setLang} as const;
}

export type ShellLang = ReturnType<typeof usePlatformLang>;
export const ShellLangContext = createContext<ShellLang | null>(null);

/** Language of the page inside AppShell (same state as the shell's language button). */
export function useShellLang(): ShellLang {
  const ctx = useContext(ShellLangContext);
  if (!ctx) throw new Error('useShellLang must be used inside AppShell');
  return ctx;
}

/** Text for components that may also render outside AppShell (falls back to Arabic). */
export function usePanelText() {
  const ctx = useContext(ShellLangContext);
  return ctx ? {f: ctx.f, p: ctx.p, lang: ctx.lang} : {f: FLOW_TEXT.ar, p: PAGE_TEXT.ar, lang: 'ar' as PlatformLang};
}
