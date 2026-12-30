import walkAssets from '../../assets/characters/r09-walk.json' with { type: 'json' };
import type { WorldCharacterClip } from '../../runtime/characterAssets';

const clips = walkAssets.clips as Record<string, WorldCharacterClip>;

/** The eight R09 contact poses retain the same native pitch as idle and talk. */
export function r09ActorClip(clip: WorldCharacterClip): WorldCharacterClip {
  return Object.hasOwn(clips, clip.assetId) ? clips[clip.assetId] : clip;
}

/** The caller supplies distance along the route in snapped sprite texels. */
export function r09WalkFrame(distance: number, frameCount: number): number {
  const cycle = walkAssets.cycleDistancePx;
  return Math.floor((distance % cycle) * frameCount / cycle);
}
