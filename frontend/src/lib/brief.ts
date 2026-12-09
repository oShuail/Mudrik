// Real estate briefs (design offices). A brief is a session with sector 'real_estate'; endpoints in
// backend/real_estate/api.py. Every number on screen comes from `board`, which the backend computes from
// the Brief Spec each time (allowed areas, gross areas, cost, fees, flags, preview blocks).
import type {VillaWork} from './studio';
import {ApiError} from './api';
import {authToken, loginUrl, signOut} from './auth';
import {trackedFetch} from './busy';
import type {Design, House, HouseOption} from '../components/realestate/house/types';

const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000';

export type Zone = 'guest' | 'family' | 'private' | 'service' | 'circulation' | 'parking';
export type FloorKey = 'basement' | 'ground' | 'first' | 'upper_annex';
export interface Space {
  id: string; room: string; label_ar: string; label_en: string; zone: Zone; count: number; each_m2: number;
  m2: number; min_m2: number | null; source: string; note: string;
}
export interface RuleValue { m2: number; pct_used?: number; values?: {momah_2024: unknown; amanah_form: unknown}; source: string; working: string }
export interface BoardFloor {
  key: FloorKey; label_ar: string; label_en: string; spaces: Space[]; net_m2: number; gross_m2: number;
  circulation_m2: number; use: string; allowed_m2: number | null; allowed: RuleValue | null; over: boolean;
  outside_coverage: boolean; working: string;
}
export interface Flag { id: string; level: 'ok' | 'info' | 'warn' | 'office'; text_ar: string; text_en: string; floor?: string; question?: string }
export interface Block { id: string; floor: FloorKey; zone: Zone; x: number; y: number; z: number; w: number; d: number; h: number; area_m2: number }
export interface Preview {
  available: boolean; blocks: Block[]; clipped: string[]; floor_height_m: number; max_height_m: number; top_m: number;
  plot?: {w: number; d: number}; envelope?: {x0: number; x1: number; y0: number; y1: number};
  streets?: {side: string; width_m: number}[];
}
export interface Cost {
  total_m2: number; finish: 'standard' | 'premium';
  build: {low: number; high: number; rate_low: number; rate_high: number; label_ar: string; label_en: string; source: string; working: string};
  permit_fee: {value: number; label_ar: string; label_en: string; source: string; working: string};
  occupancy_certificate: {value: number; label_ar: string; label_en: string; source: string};
  design_fee: {low: number; high: number; method: string; rate: number; working: string; source: string} | null;
  design_fee_line: {label_ar: string; label_en: string};
  excludes_ar: string; excludes_en: string; budget_sar_max: number | null;
  budget_check: 'within' | 'may_exceed' | 'over' | 'unknown'; budget_working?: string; over_by?: number;
}
export interface Board {
  allowed: {
    missing: string[]; plot_m2: number | null; parking_spaces: number | null; max_height_m: number; corner: boolean;
    setbacks: Record<string, {m: number; kind: string; working: string; source: string}> | null;
    envelope: {m2: number; width_m: number; depth_m: number; working: string} | null;
    floors: Record<string, RuleValue>; total_m2: number | null; verified: boolean; amanah_question: string;
    height: {use: number; momah_2024: number; amanah_form: number; source: string};
    parking?: {spaces: number; working: string; source: string};
  };
  floors: BoardFloor[]; total_m2: number; above_ground_m2: number; allowed_total_m2: number | null;
  gross_factor: number; uncovered_share: number; cost: Cost | null; flags: Flag[]; preview: Preview;
  preview_inside: boolean; zone_labels: Record<Zone, [string, string]>; data_date: string;
  house?: House; house_options?: HouseOption[];
}
export interface BriefSpec {
  schema_version: string; spec_version: number;
  meta: {title: string; language: 'ar' | 'en'; city: string; property_type: string};
  land: {district: string | null; area_m2: number | null; frontage_m: number | null; depth_m: number | null; streets: {side: string; width_m: number}[]};
  family: {people: number | null; adults: number | null; children: number | null; elderly: number; majlis: 'separate' | 'one' | null; staff: string[]; elevator: boolean | null};
  floors: {key: FloorKey; spaces: Space[]; gross_m2: number | null; use: string}[];
  budget: {max_sar: number | null}; style: {tags: string[]; finish: 'standard' | 'premium'; upload_ids: string[]; design?: Design};
  uploads: {id: string; kind: 'sketch' | 'photo'; name: string; content_type: string; size: number}[];
  notes: {id: string; text: string; target: string}[];
  assumptions: {id: string; text_ar: string; text_en: string}[];
  open_questions: {slot: string; text_ar: string; text_en: string}[];
}
export interface Option { id: string; text_ar: string; text_en: string }
export interface Message {
  id: number; role: 'client' | 'assistant'; text: string; created_at: string; kind?: string;
  asked?: string[]; options?: Option[]; proposal_id?: string; label?: string;
}
export interface ImpactCard {
  summary_ar: string; summary_en: string; label?: string; delta_m2: number; budget_sar_max: number | null;
  before: {total_m2: number; low: number; high: number; permit_fee: number; budget_check: string};
  after: {total_m2: number; low: number; high: number; permit_fee: number; budget_check: string};
  floors: {key: FloorKey; label_ar: string; label_en: string; before_m2: number; after_m2: number; allowed_m2: number | null; over: boolean}[];
  new_flags: Flag[];
}
export interface Comment { id: number; target_type: string; target_id: string; text: string; by: string; at: string }
export interface ClientSubmission {
  id: string; version: number; status: string; submitted_at: string; review_started_at: string | null;
  decision: {decision: string; reason: string; by: string; at: string} | null; comments: Comment[]; sector?: string;
}
export interface PreviewStatus { status: 'draft' | 'sent' | 'approved'; stamp: {office: string; at: string; version: number; by: string} | null; approved_version?: number | null }
export interface BriefView {
  id: string; sector: 'real_estate'; state: string; mode: string; version: number | null; spec: BriefSpec | null; board: Board | null;
  pending: {id: string; kind: 'impact'; details: ImpactCard} | null; messages: Message[];
  versions: {version: number; change_summary: string; change_type: string; created_by: string; created_at: string; restored_from: number | null}[];
  office: {slug: string; name: string; summary: string; design_fee: {method: string; rate: number} | null} | null;
  preview: PreviewStatus; submission: ClientSubmission | null;
  /** the office's own villas closest to this brief; 'ended': the office closed the brief for changes */
  office_works?: VillaWork[]; access?: 'active' | 'ended';
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const token = authToken();
  const r = await trackedFetch(base + path, {...init, headers: {
    ...(init?.body instanceof FormData ? {} : {'Content-Type': 'application/json'}),
    ...(token ? {Authorization: `Bearer ${token}`} : {}), ...init?.headers}});
  if (r.status === 401 && typeof window !== 'undefined') {
    signOut();
    window.location.assign(loginUrl(window.location.pathname + window.location.search));
  }
  if (!r.ok) {
    let detail = r.statusText;
    try { const b = await r.json(); detail = typeof b?.detail === 'string' ? b.detail : JSON.stringify(b?.detail ?? b); } catch { /* keep */ }
    throw new ApiError(r.status, detail);
  }
  return r.json() as Promise<T>;
}
const post = (body: unknown): RequestInit => ({method: 'POST', body: JSON.stringify(body)});

export const startBrief = (studio: string) => call<BriefView>('/briefs', post({studio}));
export const getBrief = (id: string) => call<BriefView>(`/briefs/${id}`);
export const sendBriefMessage = (id: string, text: string, expected_version: number | null) =>
  call<BriefView>(`/briefs/${id}/messages`, post({text, expected_version}));
export const pickOption = (id: string, message_id: number, option_id: string, expected_version: number | null) =>
  call<BriefView>(`/briefs/${id}/options`, post({message_id, option_id, expected_version}));
export const decideImpact = (id: string, proposal: string, decision: 'confirm' | 'cancel', expected_version: number | null) =>
  call<BriefView>(`/briefs/${id}/impact/${proposal}/${decision}`, post({expected_version}));
export const chooseDesign = (id: string, design: Design, expected_version: number | null) =>
  call<BriefView>(`/briefs/${id}/design`, post({design, expected_version}));
export const undoBrief = (id: string, expected_version: number | null) => call<BriefView>(`/briefs/${id}/undo`, post({expected_version}));
export const restoreBrief = (id: string, version: number, expected_version: number | null) =>
  call<BriefView>(`/briefs/${id}/versions/${version}/restore`, post({expected_version}));
export const submitBrief = (id: string, expected_version: number, reviewed: boolean) =>
  call<{brief: BriefView}>(`/briefs/${id}/submit`, post({expected_version, reviewed}));
export const withdrawBrief = (id: string, expected_version: number) => call<{brief: BriefView}>(`/briefs/${id}/withdraw`, post({expected_version}));
export const reopenBrief = (id: string, expected_version: number | null) => call<BriefView>(`/briefs/${id}/reopen`, post({expected_version}));
export const uploadToBrief = (id: string, kind: 'sketch' | 'photo', file: File, expected_version: number | null) => {
  const form = new FormData();
  form.append('kind', kind); form.append('file', file);
  if (expected_version !== null) form.append('expected_version', String(expected_version));
  return call<BriefView>(`/briefs/${id}/uploads`, {method: 'POST', body: form});
};
export const removeUpload = (id: string, uid: string, expected_version: number | null) =>
  call<BriefView>(`/briefs/${id}/uploads/${uid}${expected_version !== null ? `?expected_version=${expected_version}` : ''}`, {method: 'DELETE'});
/** Uploads need the token, so they are fetched and shown as object URLs. */
export async function uploadUrl(path: string): Promise<string> {
  const token = authToken();
  const r = await fetch(base + path, {headers: token ? {Authorization: `Bearer ${token}`} : {}});
  if (!r.ok) throw new ApiError(r.status, r.statusText);
  return URL.createObjectURL(await r.blob());
}
export const saveOfficeSettings = (body: {design_fee: {method: 'percent_of_build' | 'per_m2'; rate: number} | null; services: string}) =>
  call<{design_fee: {method: string; rate: number} | null; services: string}>('/company/settings', post(body));

export const fmt = (n: number | null | undefined, lang: string) =>
  n === null || n === undefined ? '—' : n.toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {maximumFractionDigits: 1});
export const BRIEF_PAGE = (id: string) => `/brief?id=${encodeURIComponent(id)}`;
