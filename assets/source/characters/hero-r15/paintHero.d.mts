export type HeroPose = 'idle' | 'ready' | 'win' | 'think' | 'walk';
export const heroRevision: string;
interface HeroSurface {
  fillStyle: unknown;
  fillRect(x: number, y: number, w: number, h: number): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
}
type Look = Record<'hair' | 'hairColor' | 'skinTone' | 'headwear' | 'top' | 'bottom' |
  'footwear' | 'heldItem' | 'backpack' | 'companion' | 'badge', string>;
export function paintHero(surface: HeroSurface, profile: Look, direction: 'left' | 'right' | 'up' | 'down',
  pose: HeroPose, tick: number, seated: boolean): void;
