import { heroRevision, paintHero } from '../../../../../assets/source/characters/hero-r15/paintHero.mjs';
import type { AvatarProfile } from './model.js';

export const snapshotRevision = `portrait-v1:${heroRevision}:idle`;

/** Mirror the browser's integer rectangles into an 80×80 crop at 2×.
 * No DOM, user-supplied artwork or browser screenshot enters the saved PNG. */
export function heroSnapshot(avatar: AvatarProfile): Buffer {
  const rgba = Buffer.alloc(160 * 160 * 4);
  let transform = { x: -16, y: 0, sign: 1 };
  const stack: typeof transform[] = [];
  const surface = {
    fillStyle: '#000000',
    save() { stack.push({ ...transform }); },
    restore() { transform = stack.pop()!; },
    translate(x: number, y: number) { transform.x += transform.sign * x; transform.y += y; },
    scale(x: number) { transform.sign *= x; },
    fillRect(x: number, y: number, w: number, h: number) {
      const left = transform.x + (transform.sign < 0 ? -x - w : x);
      const top = transform.y + y;
      const color = Number.parseInt(this.fillStyle.slice(1) + 'ff', 16);
      for (let row = Math.max(0, top * 2); row < Math.min(160, (top + h) * 2); row++) {
        for (let col = Math.max(0, left * 2); col < Math.min(160, (left + w) * 2); col++) {
          rgba.writeUInt32BE(color, (row * 160 + col) * 4);
        }
      }
    },
  };
  paintHero(surface, { ...avatar, companion: 'companion.none' }, 'down', 'idle', 0, false);
  return rgba;
}
