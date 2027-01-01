import walkAssets from '../../assets/characters/r11-walk.json' with { type: 'json' };
import restAssets from '../../assets/characters/r11-rest.json' with { type: 'json' };
import type { WorldCharacterClip } from '../../runtime/characterAssets';

const clips = { ...walkAssets.clips, ...restAssets.clips } as Record<string, WorldCharacterClip>;

/** Replace just the five people on the R09 plaza. Preserve the original manifest. */
export function r09ActorClip(clip: WorldCharacterClip): WorldCharacterClip {
  return Object.hasOwn(clips, clip.assetId) ? clips[clip.assetId] : clip;
}

/** A route starts and ends near the passing pose, with feet close together. */
export function r09WalkFrame(distance: number, frameCount: number): number {
  const cycle = walkAssets.cycleDistancePx;
  return Math.floor(((distance + cycle / 4) % cycle) * frameCount / cycle);
}
