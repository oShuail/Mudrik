// The illustrative house from the backend (backend/real_estate/plan.py). Coordinates in metres:
// x along the street (0 = the plot's left edge seen from the street), y away from the street, z up.
import type {FloorKey, Zone} from '../../../lib/brief';

export interface Rect { x0: number; x1: number; y0: number; y1: number }
export interface Door { axis: 'h' | 'v'; x?: number; y?: number; at: number; w: number; main?: boolean }
export interface Win { edge: 'front' | 'back' | 'left' | 'right'; at: number; w: number; high: boolean }
export interface Room extends Rect {
  id: string; space: string; room: string; zone: Zone; label_ar: string; label_en: string; net_m2: number;
  furniture: string; doors: Door[]; windows: Win[];
}
export interface Wall { axis: 'h' | 'v'; c: number; a: number; b: number; outer: boolean }
export interface HouseFloor {
  key: FloorKey; level: number; z0: number; height: number; rect: Rect; rooms: Room[]; corridor: Rect | null;
  stair: Rect | null; entrance: {x: number; y: number; w: number} | null; walls: Wall[]; area_m2: number;
  bays?: Rect[]; use?: string; label_ar: string; label_en: string;
}
export type Design = 'modern' | 'najdi' | 'classic';
export interface House {
  available: boolean; design: Design; style: Design; layout: string; label_ar: string; label_en: string;
  note_ar: string; note_en: string; finish: string; floor_height_m: number; plot: {w: number; d: number};
  streets: {side: string; width_m: number}[]; envelope: Rect; max_height_m: number; floors: HouseFloor[];
  site: {parking: Rect[]; garden: Rect | null; trees: {x: number; y: number; kind: 'palm' | 'tree'}[]; gate: {x0: number; x1: number}};
  top_m: number;
}
export interface HouseOption { id: Design; label_ar: string; label_en: string; note_ar: string; note_en: string; house: House }

export const ZONE_FLOOR: Record<Zone, string> = {
  guest: '#E9D7AE', family: '#CFE0C7', private: '#EBCFCB', service: '#D3DAE6', circulation: '#EFEBE2', parking: '#C9CDD4',
};
export const FACADE: Record<Design, {wall: string; trim: string; accent: string; frame: string; boundary: string}> = {
  modern: {wall: '#EEE8DD', trim: '#3F4550', accent: '#9A6B43', frame: '#2B2F36', boundary: '#E2DACB'},
  najdi: {wall: '#D6B48C', trim: '#B88E62', accent: '#7A4E2C', frame: '#5A3B22', boundary: '#CDAA80'},
  classic: {wall: '#F3EDE0', trim: '#D9CDB4', accent: '#C9B48E', frame: '#F8F5EE', boundary: '#E8E0CF'},
};
