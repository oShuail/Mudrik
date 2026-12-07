'use client';
// Projects opened in this browser. The API keeps sessions in memory and has no "list sessions"
// endpoint (and no accounts), so the platform remembers the session ids it created here and asks the
// API for each one's live state. Nothing here is invented: a session the API no longer knows is shown
// as unavailable.
import {useCallback, useEffect, useState} from 'react';
import {ApiError, getSession, type SessionView} from './api';

export interface ProjectRef { id: string; created_at: string }
const LIST_KEY = 'mudrik.projects';
const CURRENT_KEY = 'mudrik.currentProject';

const read = (): ProjectRef[] => {
  try { const v = JSON.parse(window.localStorage.getItem(LIST_KEY) ?? '[]'); return Array.isArray(v) ? v : []; }
  catch { return []; }
};

export function rememberProject(id: string) {
  const list = read().filter(p => p.id !== id);
  window.localStorage.setItem(LIST_KEY, JSON.stringify([{id, created_at: new Date().toISOString()}, ...list].slice(0, 50)));
  window.localStorage.setItem(CURRENT_KEY, id);
}
export const listProjects = (): ProjectRef[] => read();
export const currentProjectId = (): string | null => window.localStorage.getItem(CURRENT_KEY);
export const openProject = (id: string) => window.localStorage.setItem(CURRENT_KEY, id);
export const closeProject = () => window.localStorage.removeItem(CURRENT_KEY);
export function forgetProject(id: string) {
  window.localStorage.setItem(LIST_KEY, JSON.stringify(read().filter(p => p.id !== id)));
  if (currentProjectId() === id) closeProject();
}
export function forgetAllProjects() {
  window.localStorage.removeItem(LIST_KEY);
  closeProject();
}

export type ProjectStatus = 'loading' | 'none' | 'missing' | 'error' | 'ready';

/** The current project's session, loaded from the API. */
export function useCurrentProject() {
  const [session, setSession] = useState<SessionView | null>(null);
  const [status, setStatus] = useState<ProjectStatus>('loading');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const id = currentProjectId();
    if (!id) { setSession(null); setStatus('none'); return; }
    try { setSession(await getSession(id)); setStatus('ready'); }
    catch (e) {
      setSession(null);
      if (e instanceof ApiError && e.status === 404) setStatus('missing');
      else { setStatus('error'); setError(e instanceof Error ? e.message : String(e)); }
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  return {session, setSession, status, error, reload: load};
}

/** Group of a backend state, for badges and filters. */
export type StateGroup = 'intake' | 'design' | 'review' | 'approved' | 'changes' | 'closed';
export function stateGroup(state: string): StateGroup {
  if (['intake', 'clarifying', 'generating'].includes(state)) return 'intake';
  if (['submitted', 'in_review'].includes(state)) return 'review';
  if (state === 'approved') return 'approved';
  if (state === 'changes_requested') return 'changes';
  if (['declined', 'withdrawn'].includes(state)) return 'closed';
  return 'design'; // editing, impact_confirm, diagnosing, ready
}
