// 3.2: messages between the workspace page and the prototype iframe (/preview).
// Same-origin only; the iframe never receives code, only App Spec data.
import type {AppSpec} from './contracts';

export type ToPreview = {type: 'mudrik:spec'; spec: AppSpec; editMode: boolean; selectedId: string | null;
  /** jump to a screen (the stage's screen list); ``n`` changes on every jump so the same screen can be picked again */
  goto?: {screen: string; n: number}};
export type FromPreview = {type: 'mudrik:ready'} | {type: 'mudrik:select'; componentId: string};

export function isToPreview(data: unknown): data is ToPreview {
  const d = data as ToPreview | null;
  return !!d && d.type === 'mudrik:spec' && typeof d.spec === 'object' && d.spec !== null && Array.isArray(d.spec.screens);
}

export function isFromPreview(data: unknown): data is FromPreview {
  const d = data as FromPreview | null;
  return !!d && (d.type === 'mudrik:ready' || (d.type === 'mudrik:select' && typeof d.componentId === 'string'));
}
