'use client';
// The signed-in client's projects. The API owns the list and checks ownership on every call;
// this file only remembers which project is open in the inner pages.
import {useCallback, useEffect, useState} from 'react';
import {ApiError, getSession, type SessionView} from './api';

const CURRENT_KEY = 'mudrik.currentProject';

/** The project the inner pages (preview, editor, versions, proposal) show. The list itself comes
 * from the signed-in client's account (GET /me/sessions), not from this browser. */
export const currentProjectId = (): string | null => window.localStorage.getItem(CURRENT_KEY);
export const openProject = (id: string) => window.localStorage.setItem(CURRENT_KEY, id);
export const closeProject = () => window.localStorage.removeItem(CURRENT_KEY);
export const rememberProject = openProject;
/** The studio a client last chose (from its /start/<studio> link or the workspace picker). */
export const PICKED_STUDIO = 'mudrik.pickedStudio';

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
