import { readFileSync } from 'node:fs';
import { heroRevision, paintHero } from '../../../../../assets/source/characters/hero-r16/paintHero.mjs';
import type { AvatarProfile } from './model.js';
import { decodeRgbaPng } from './portraitPng.js';

export const snapshotRevision = `portrait-v1:${heroRevision}:idle`;

function page(file: string) {
  const root = new URL('../../../../../assets/source/characters/hero-r16/', import.meta.url);
  return decodeRgbaPng(readFileSync(new URL(file + '.png', root)));
}
let pages: Record<string, ReturnType<typeof page>> | undefined;

/** Crop the resting front pose. Companions belong to the full-body view only. */
export function heroSnapshot(avatar: AvatarProfile): Buffer {
  pages ??= { heads: page('heads'), outfits: page('outfits'), kit: page('kit') };
  const pixels = paintHero(pages, { ...avatar, companion: 'companion.none' });
  const rgba = Buffer.alloc(160 * 160 * 4);
  for (let y = 0; y < 160; y++) {
    const offset = (y * 224 + 32) * 4;
    rgba.set(pixels.subarray(offset, offset + 640), y * 640);
  }
  return rgba;
}
