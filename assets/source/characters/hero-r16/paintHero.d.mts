export type HeroPose = 'idle' | 'ready' | 'win' | 'think' | 'walk' | 'submit' | 'lose';
export const heroRevision: string;
type Look = Record<'hair' | 'hairColor' | 'skinTone' | 'headwear' | 'top' | 'bottom' |
  'footwear' | 'heldItem' | 'backpack' | 'companion' | 'badge', string> & { characterId?: string };
export type Sheets = Record<string,{width: number; pixels: Uint8Array | Uint8ClampedArray}>;
export function identity(profile: Look): string;
export function typingFrame(tick: number): 0 | 1;
export function deskSheet(profile: Look): string;
export interface HeroMotion {
  headX?: number;
  headY?: number;
  seatX?: number;
  seatY?: number;
  breath?: number;
  blink?: number;
  gazeX?: number;
  gazeY?: number;
  gesture?: boolean;
  deskFrame?: number;
  expression?: 'heads' | 'joy' | 'focus';
}
export function paintHero(sheets: Sheets, profile: Look, direction?: 'left' | 'right' | 'up' | 'down',
  pose?: HeroPose, tick?: number, seated?: boolean, motion?: HeroMotion): Uint8ClampedArray;
