// 3.4: all backend calls live here. Endpoints: backend/main.py (see docs/INTEGRATION.md).
// Every call carries the signed-in user's token (lib/auth.ts); a 401 signs out and opens the sign-in page.
import type {AppSpec, MessageResult} from './contracts';
import {authToken, loginUrl, signOut} from './auth';
import {trackedFetch} from './busy';

const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000';

export class ApiError extends Error {
  constructor(public status: number, public detail: string) {
    super(`API ${status}: ${detail}`);
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = authToken();
  const r = await trackedFetch(base + path, {...options, headers: {
    ...(options?.body instanceof FormData ? {} : {'Content-Type': 'application/json'}),
    ...(token ? {Authorization: `Bearer ${token}`} : {}), ...options?.headers}});
  if (r.status === 401 && typeof window !== 'undefined') {
    signOut();
    window.location.assign(loginUrl(window.location.pathname));
  }
  if (!r.ok) {
    let detail = r.statusText;
    try {
      const body = await r.json();
      detail = typeof body?.detail === 'string' ? body.detail : JSON.stringify(body?.detail ?? body);
    } catch { /* keep statusText */ }
    throw new ApiError(r.status, detail);
  }
  return r.json() as Promise<T>;
}

/** Session summary from the versioned endpoints; spec is null only before the first prototype. */
export interface ImpactDetails {
  added_features: string[]; removed_features: string[]; changed_features: string[];
  added_screens: string[]; removed_screens: string[]; changed_screens: string[];
  budget_fit: string; effort_change: {hours_min: number; hours_max: number};
  estimate: {sar_min: number; sar_max: number; unpriced: string[]};
}
/** A look direction offered after "I don't like it": hand-made presets, or learned style clusters. */
export interface LookDirection { style_id: string; title_ar: string; title_en: string; area: 'colors' | 'layout' | 'navigation';
  source: 'preset' | 'learned'; theme: Partial<NonNullable<AppSpec['theme']>> }
export interface ThemeDetails {
  theme: NonNullable<AppSpec['theme']>; warnings?: string[];
  changed?: Partial<NonNullable<AppSpec['theme']>>; direction?: Omit<LookDirection, 'theme'>;
  detections?: {image: number; components: {label: string}[] | null; palette: string[]}[];
}
export type Pending = {id: string} & ({kind: 'impact'; details: ImpactDetails} | {kind: 'references' | 'style'; details: ThemeDetails});
export interface Studio { slug: string; name: string; sector?: string; summary?: string }
export interface SessionView { pending?: Pending | null; id: string; state: string; spec: AppSpec | null; version: number | null; mode: 'fixture' | 'live'; studio?: Studio | null }
export interface ProjectSummary { id: string; sector?: 'app_maker' | 'real_estate'; state: string; mode: string; created_at: string; version: number | null; app_name: string; studio: Studio | null; access?: 'active' | 'ended' }
export interface MessageView extends SessionView { reply: string; route: string; choices: string[]; directions?: LookDirection[] }
export interface VersionInfo {
  version: number; parent_version: number | null; change_summary: string; change_type: string;
  created_by: string; restored_from: number | null; created_at: string;
}
export interface VersionList { session_id: string; latest: number | null; versions: VersionInfo[] }
export type PatchOp = {op: 'add' | 'replace' | 'remove' | 'test'; path: string; value?: unknown};

const post = (body: unknown): RequestInit => ({method: 'POST', body: JSON.stringify(body)});

export const createIntakeSession = (studio: string) => request<SessionView>('/sessions/intake', post({studio}));
export const listMyProjects = () => request<ProjectSummary[]>('/me/sessions');
export const listStudios = () => request<Studio[]>('/studios');
export const getStudio = (slug: string) => request<Studio>(`/studios/${encodeURIComponent(slug)}`);
export const getSession = (id: string) => request<SessionView>(`/sessions/${id}`);
export interface ChatMessage { role: 'client' | 'assistant'; text: string; route: string | null; choices: string[]; directions?: LookDirection[];
  selected_component_id: string | null; created_at: string | null }
/** The project's chat, oldest first, so the workspace shows it again after a reload. */
export const getMessages = (id: string) => request<{messages: ChatMessage[]}>(`/sessions/${id}/messages`);
export const getSpec = (id: string, version?: number) =>
  request<AppSpec>(`/sessions/${id}/spec${version ? `?version=${version}` : ''}`);
export const sendMessage = (id: string, text: string, selected_component_id?: string | null) =>
  request<MessageResult & MessageView>(`/sessions/${id}/messages`, post({text, selected_component_id: selected_component_id ?? null}));
export const listVersions = (id: string) => request<VersionList>(`/sessions/${id}/versions`);
export const undo = (id: string, expected_version: number) =>
  request<SessionView>(`/sessions/${id}/undo`, post({expected_version}));
export const restoreVersion = (id: string, version: number, expected_version: number) =>
  request<SessionView>(`/sessions/${id}/versions/${version}/restore`, post({expected_version}));
export const applyPatch = (id: string, selected_component_id: string, patch: PatchOp[], expected_version: number, summary?: string) =>
  request<SessionView>(`/sessions/${id}/patch`, post({selected_component_id, patch, expected_version, ...(summary ? {summary} : {})}));

// ---- 6.1 proposal: submit, withdraw, reopen (the session id is the client's capability) -----------
export interface ReviewComment { id: number; target_type: 'feature' | 'screen' | 'general'; target_id: string; text: string; by: string; at: string }
export interface Decision { decision: 'approve' | 'request_changes' | 'decline'; reason: string; by: string; at: string }
export type SubmissionStatus = 'submitted' | 'in_review' | 'approved' | 'changes_requested' | 'declined' | 'withdrawn';
export interface MySubmission {
  id: string; version: number; status: SubmissionStatus; submitted_at: string; review_started_at: string | null;
  decision: Decision | null; comments: ReviewComment[]; notified: string; sector: string;
}
export interface SubmitResult { session: SessionView; submission: MySubmission }
export const submitProposal = (id: string, expected_version: number) =>
  request<SubmitResult>(`/sessions/${id}/submit`, post({expected_version, reviewed: true}));
export const withdrawProposal = (id: string, expected_version: number) =>
  request<SubmitResult>(`/sessions/${id}/withdraw`, post({expected_version}));
export const reopenProposal = (id: string, expected_version: number) =>
  request<SessionView>(`/sessions/${id}/reopen`, post({expected_version}));
export const getMySubmission = (id: string) => request<MySubmission | null>(`/sessions/${id}/submission`);
/** The export needs the token, so it is fetched and saved as a file instead of a plain link. */
export async function downloadMyExport(id: string) {
  const data = await request<unknown>(`/sessions/${id}/submission/export.json`);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}));
  const a = Object.assign(document.createElement('a'), {href: url, download: `mudrik-proposal-${id.slice(0, 8)}.json`});
  a.click();
  URL.revokeObjectURL(url);
}

/** ``version`` is null before the first prototype exists: the server keeps the look and proposes it with v1. */
export function uploadReferences(id: string, version: number | null, files: File[]) {
  const body = new FormData();
  if (version !== null) body.append('expected_version', String(version));
  files.forEach(file => body.append('files', file));
  return request<SessionView>(`/sessions/${id}/references`, {method: 'POST', body});
}
export const decide = (id: string, p: Pending, version: number, action: 'confirm' | 'cancel') =>
  request<SessionView>(`/sessions/${id}/${p.kind}/${action}`, post({proposal_id:p.id, expected_version:version}));
type Option = {name: string; cost_max_sar: number; dropped_ids: string[]};
export const cheaper = (id: string, p: Pending, version: number) =>
  request<{status:string; original?:Option; best_within_budget?:Option; leanest_mvp?:Option; unpriced?:string[]}>(
    `/sessions/${id}/impact/options`, post({proposal_id:p.id, expected_version:version}));
