export type HeroPose = 'idle' | 'ready' | 'win' | 'think' | 'walk' | 'submit' | 'lose';
export const heroRevision: string;
type Look = Record<'hair' | 'hairColor' | 'skinTone' | 'headwear' | 'top' | 'bottom' |
  'footwear' | 'heldItem' | 'backpack' | 'companion' | 'badge', string> & { characterId?: string };
export type Sheets = Record<string,{width: number; pixels: Uint8Array | Uint8ClampedArray}>;
export function identity(profile: Look): string;
export function typingFrame(tick: number): 0 | 1;
export function deskSheet(profile: Look): string;
export function paintHero(sheets: Sheets, profile: Look, direction?: 'left' | 'right' | 'up' | 'down',
  pose?: HeroPose, tick?: number, seated?: boolean): Uint8ClampedArray;
