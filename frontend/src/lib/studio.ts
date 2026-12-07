// 6.2 / 6.3: studio (company) side of the API. Every /company/* call sends the signed-in studio user's
// token (lib/auth.ts); the backend scopes each answer to that user's studio.
import type {AppSpec} from './contracts';
import {ApiError, type Decision, type ReviewComment, type SubmissionStatus, type VersionInfo} from './api';
import {authToken, signOut} from './auth';
import type {ScopeReport} from './scope';
import {trackedFetch} from './busy';

const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'; // same default as lib/api.ts

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = authToken();
  const headers: Record<string, string> = {...(init.body && !(init.body instanceof FormData) ? {'Content-Type': 'application/json'} : {})};
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await trackedFetch(base + path, {...init, headers});
  if (r.status === 401) signOut();
  if (!r.ok) {
    let detail: string = r.statusText;
    try {
      const body = await r.json();
      const d = body?.detail;
      detail = typeof d === 'string' ? d : d?.errors ? [d.message, ...d.errors].join('\n') : JSON.stringify(d ?? body);
    } catch { /* keep statusText */ }
    throw new ApiError(r.status, detail);
  }
  return r.json() as Promise<T>;
}


export type Sector = 'app_maker' | 'real_estate';
export interface InboxRow {
  id: string; session_id: string; sector: Sector; app_name: string; category: string; version: number;
  status: SubmissionStatus; submitted_at: string; days_waiting: number; budget_fit: string;
  estimate: ScopeReport['estimate']; budget_sar_max: number | null; risk_flags: number;
}
export interface SimilarProject {
  id: string; title: string; category: string; overlap: number; shared_features: string[];
  actual_hours: number | null; duration_weeks: number | null; demo_data: boolean;
}
export interface EstimateOverride { sar_min: number; sar_max: number; reason: string; by: string; at: string; original: ScopeReport['estimate'] }
export interface Submission {
  id: string; session_id: string; company_id: string; sector: Sector; version: number; spec: AppSpec;
  scope: ScopeReport; history: VersionInfo[]; similar_projects: SimilarProject[]; submitted_at: string;
  status: SubmissionStatus; review_started_at: string | null; decision: Decision | null;
  comments: ReviewComment[]; estimate_overrides: EstimateOverride[];
}
export interface CatalogRow {
  id: string; name: string; category: string; platforms: string[]; effort_hours_min: number; effort_hours_max: number;
  requires: string[]; status: string;
}
export interface PastProject {
  id: string; title: string; category: string; description?: string; features: string[]; platforms: string[];
  actual_hours: number | null; duration_weeks: number | null; demo_data: boolean;
}
/** What the studio can and cannot build. It is added to the AI chat's prompt for this studio's projects. */
export interface StudioContext { summary: string; can_do: string[]; cannot_do: string[]; notes: string }
export interface CompanyReview { decision: 'approve' | 'reject'; reason: string; by: string; at: string }
export interface CompanyProfile {
  id: string; slug: string; name: string; sector: Sector; reviewer: string; role: 'admin' | 'reviewer';
  status: 'pending' | 'approved' | 'rejected'; review: CompanyReview | null; context: StudioContext;
  catalog_source: string; catalog_count: number; rates: {role: string; hourly_rate_sar: number}[];
  past_projects: PastProject[];
  settings: {design_fee: {method: 'percent_of_build' | 'per_m2'; rate: number} | null; services: string};
  profile: {name: string; minimum_project_sar: number; typical_timeline_weeks: number[]; integrations: string[]; demo_data: boolean};
}
export interface NewComment { target_type: 'feature' | 'screen' | 'general' | 'floor' | 'block' | 'space'; target_id: string; text: string }
export interface DecisionBody {
  decision: Decision['decision']; reason?: string; comments?: NewComment[];
  estimate_override?: {sar_min: number; sar_max: number; reason: string} | null;
}

const post = (body?: unknown): RequestInit => ({method: 'POST', ...(body === undefined ? {} : {body: JSON.stringify(body)})});

export const getProfile = () => call<CompanyProfile>('/company/profile');
export const saveContext = (body: StudioContext) => call<StudioContext>('/company/context', post(body));
export const getCatalog = () => call<CatalogRow[]>('/company/catalog');
export const getInbox = (sector?: Sector) => call<InboxRow[]>(`/company/submissions${sector ? `?sector=${sector}` : ''}`);
export const getSubmission = (id: string) => call<Submission>(`/company/submissions/${id}`);
export const startReview = (id: string) => call<Submission>(`/company/submissions/${id}/start`, post());
export const decide = (id: string, body: DecisionBody) => call<Submission>(`/company/submissions/${id}/decision`, post(body));
export const saveRates = (rates: {role: string; hourly_rate_sar: number}[]) =>
  call<{role: string; hourly_rate_sar: number}[]>('/company/rates', post({rates}));
export const saveProfile = (body: {minimum_project_sar?: number; typical_timeline_weeks?: number[]}) =>
  call<CompanyProfile['profile']>('/company/profile', post(body));
export const addPastProject = (body: Omit<PastProject, 'demo_data' | 'description'> & {description?: string}) =>
  call<PastProject>('/company/past-projects', post(body));
export async function removePastProject(id: string) {
  const token = authToken();
  const r = await fetch(`${base}/company/past-projects/${encodeURIComponent(id)}`, {method: 'DELETE', headers: token ? {Authorization: `Bearer ${token}`} : {}});
  if (!r.ok) throw new ApiError(r.status, r.statusText);
}
export function importCatalog(file: File) {
  const body = new FormData();
  body.append('file', file);
  return call<{imported: number; source: string}>('/company/catalog/import', {method: 'POST', body});
}
/** The export needs the bearer token, so it is fetched and saved as a file instead of a plain link. */
export async function downloadExport(id: string) {
  const data = await call<unknown>(`/company/submissions/${id}/export.json`);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}));
  const a = Object.assign(document.createElement('a'), {href: url, download: `mudrik-submission-${id.slice(0, 8)}.json`});
  a.click();
  URL.revokeObjectURL(url);
}
