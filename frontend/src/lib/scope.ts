// Read-only scope report of a session (GET /sessions/{id}/scope): demo-catalog estimate, budget fit and
// feasibility, computed by the backend rules (backend/rules/impact.py). Kept here so the shared api.ts is untouched.
import {authToken} from './auth';
import type {SessionView} from './api';

const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'; // same default as lib/api.ts

export interface ScopeReport {
  estimate: {hours_min: number; hours_max: number; sar_min: number; sar_max: number; unpriced: string[]; source: string};
  budget_fit: string;
  feasibility: {feature_id: string; status: string; source: string | null; reason: string}[];
}

export async function getScope(id: SessionView['id']): Promise<ScopeReport> {
  const token = authToken();
  const r = await fetch(`${base}/sessions/${id}/scope`, {headers: token ? {Authorization: `Bearer ${token}`} : {}});
  if (!r.ok) throw new Error(`API ${r.status}`);
  return r.json() as Promise<ScopeReport>;
}

/** Whole numbers with Latin digits in both languages (same as the versions page). */
export const num = (n: number, lang: string) =>
  Math.round(n).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB');

/** Colour group of a budget-fit or feasibility value, reusing the platform badge styles. */
export const fitTone = (v: string) =>
  v === 'within_budget' || v === 'supported' ? 'approved'
  : v === 'over_budget' || v === 'not_offered' ? 'closed'
  : v === 'no_budget' ? 'intake' : 'review';
