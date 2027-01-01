import type { WorldCharacterDefinition } from '../../runtime/characterAssets';
import type { stationCrowdPlan } from './stationCrowd';

/** Coordinates belong to the R08/R09 512×288 composition, never to a viewport. */
export const R09_ACTOR_SPACE = { width: 512, height: 288 } as const;
type Point = [number, number];
type Placement = { point: Point; patrol?: [number, number] };
type WalkPlan = Extract<ReturnType<typeof stationCrowdPlan>[number], { action: 'walk' }>;

const PLACEMENTS: Record<string, Placement> = {
  'character.r01.observer': { point: [121, 217], patrol: [116, 156] },
  'npc.r01.vera': { point: [285, 205] },
  'companion.r01.pascal': { point: [194, 247] },
  'animal_squirrel': { point: [104, 229] },
  'bird_tit': { point: [371, 229] },
};
const QUAY: Record<string, Placement> = { ...PLACEMENTS,
  'character.r01.observer': { point: [121, 219], patrol: [116, 143] },
  'npc.r01.vera': { point: [296, 212] },
};
const CROWD_IDS = new Set(['npc.r01.field-worker', 'npc.r01.map-worker', 'npc.r01.shift-worker']);

export function r09ActorDepth(footY: number): number {
  return 20 + Math.max(0, Math.min(R09_ACTOR_SPACE.height, footY)) / R09_ACTOR_SPACE.height * 10;
}

/**
 * Reuse accepted authored frames, durations and foot pivots. Unknown NPCs are not
 * copied to arbitrary positions; in particular no old fountain overlays the
 * fountain already drawn into this composition. The source manifest is untouched.
 */
export function r09CharacterDefinition(source: WorldCharacterDefinition, quay = false): WorldCharacterDefinition | undefined {
  // Every actor uses the same sampling pitch as the 1024-wide architecture
  // plane. The frame box can vary (including the 32 px companion), the pitch cannot.
  const displayHeight = source.clips.idle.frameHeight / 2;
  if (source.role === 'crowd' && CROWD_IDS.has(source.id)) {
    return { ...source, displayHeight, positions: { landscape: [0, 0], portrait: [0, 0] } };
  }
  const placement = source.role === 'npc' ? (quay ? QUAY : PLACEMENTS)[source.id] : undefined;
  if (!placement) return undefined;
  const motion = placement.patrol && source.motion && source.clips.walk ? {
    ...source.motion,
    // Nine scene units per second keep the accepted cadence of 18 sprite texels/s.
    speed: 9,
    patrol: {
      landscape: [...placement.patrol] as Point,
      portrait: [...placement.patrol] as Point,
      depth: r09ActorDepth(placement.point[1]),
    },
  } : undefined;
  return {
    ...source,
    displayHeight,
    positions: { landscape: [...placement.point], portrait: [...placement.point] },
    motion,
  };
}

/** Preserve the published foot line and spawn point, with an idle at each end. */
export function r09PatrolPlan(actor: WorldCharacterDefinition): WalkPlan | undefined {
  if (!actor.motion?.patrol) return undefined;
  const [left, right] = actor.motion.patrol.landscape;
  const [anchor, y] = actor.positions.landscape;
  const [start, end] = actor.motion.direction === 'right' ? [left, right] : [right, left];
  const msPerPixel = 1000 / actor.motion.speed;
  return {
    id: actor.id, costume: 0, visitors: 0, action: 'walk',
    from: [start, y], to: [end, y],
    travelMs: (right - left) * msPerPixel, offset: Math.abs(anchor - start) * msPerPixel,
  };
}

/** Short authored fauna cues keep their timing; their travel fits this scene. */
export function r09FaunaOffset(x: number, y: number): Point { return [x * .4, y * .4]; }

/** The new courtyard has no matching pair of R01 seats. Every pose has firm ground. */
export function r09CrowdPlan(quay = false): ReturnType<typeof stationCrowdPlan> {
  return [
    { id: 'colleague-west', costume: 1, visitors: 0, action: 'talk', point: [344, 221], facesLeft: false, second: false, offset: 0 },
    { id: 'colleague-east', costume: 0, visitors: 0, action: 'talk', point: [357, 222], facesLeft: true, second: true, offset: 0 },
    { id: 'visitor-1', costume: 1, visitors: 1, action: 'walk', from: quay ? [368, 221] : [388, 222], to: quay ? [400, 221] : [420, 222], travelMs: 4267, offset: 1000 },
    { id: 'visitor-2', costume: 2, visitors: 2, action: 'talk', point: quay ? [192, 244] : [192, 236], facesLeft: false, second: false, offset: 1200 },
    { id: 'visitor-3', costume: 1, visitors: 3, action: 'talk', point: quay ? [205, 245] : [205, 237], facesLeft: true, second: true, offset: 1200 },
    { id: 'visitor-4', costume: 0, visitors: 4, action: 'walk', from: [138, 264], to: [206, 264], travelMs: 6933, offset: 667 },
    { id: 'visitor-5', costume: 1, visitors: 5, action: 'walk', from: [75, 207], to: [112, 207], travelMs: 4933, offset: 2000 },
    { id: 'visitor-6', costume: 0, visitors: 6, action: 'walk', from: [249, 274], to: [311, 274], travelMs: 6667, offset: 3067 },
  ];
}

export function r09HasContactShadow(definition: WorldCharacterDefinition): boolean {
  return definition.role === 'crowd' || definition.id === 'character.r01.observer' || definition.id === 'npc.r01.vera';
}

// Ground footprints of the west lantern, archive door and east terrace.
// Three bounded light bands keep Canvas tint caches small as people walk.
const COURTYARD_LIGHTS = [[115, 220, 24, 10], [294, 206, 16, 14], [337, 219, 25, 11]] as const;
export function r09LampBand(x: number, y: number): number {
  let nearest = Infinity;
  for (const [cx, cy, rx, ry] of COURTYARD_LIGHTS) {
    nearest = Math.min(nearest, ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2);
  }
  return nearest <= .5 ? 3 : nearest <= .85 ? 2 : nearest <= 1 ? 1 : 0;
}
