import type { stationCrowdPlan } from './stationCrowd';

type Plan = ReturnType<typeof stationCrowdPlan>[number];
type Walk = Extract<Plan, { action: 'walk' }>;
type Pair = Extract<Plan, { action: 'talk' }>;

export const OBSERVER_REST_MS = 2500;
const EASE_MS = 420;

/** Integrate linear acceleration at each end, keeping cruise speed and the spawn
 * offset intact. Travel time increases by one ramp. The easing must not shorten
 * any step: foot phase is taken from the resulting *snapped* position. */
export function courtyardRoute(plan: Walk, timeMs: number) {
  const observer = plan.visitors === 0;
  const rest = observer ? OBSERVER_REST_MS : 1300 + plan.visitors * 100;
  const ramp = Math.min(EASE_MS, plan.travelMs * .25);
  const moving = plan.travelMs + ramp;
  const leg = moving + rest;
  const clock = (timeMs + plan.offset + ramp * .5) % (2 * leg);
  const back = clock >= leg;
  const t = clock % leg;
  const left = Math.max(0, moving - t);
  const progress = t < ramp ? t * t / (2 * ramp)
    : left < ramp ? plan.travelMs - left * left / (2 * ramp) : t - ramp * .5;
  const fraction = back ? 1 - progress / plan.travelMs : progress / plan.travelMs;
  const x = plan.from[0] + (plan.to[0] - plan.from[0]) * fraction;
  const y = plan.from[1] + (plan.to[1] - plan.from[1]) * fraction;
  // Mirror halfway through the 180 ms frontal pose. The observer then has
  // 100 ms in three-quarter view before the first step in the new direction.
  const turned = t >= leg - (observer ? 190 : 110);
  return {
    x, y, facesLeft: (plan.from[0] > plan.to[0]) !== (back !== turned),
    action: t < moving ? 'walk' as const : 'idle' as const,
    elapsed: Math.max(0, t - moving) + (observer ? 0 : 750),
  };
}

// The two voices take turns. Not every reply gets a nod. The silent part of
// each turn uses the breathing loop, not frame zero of the preceding speech.
const LINES = [500, 3300, 7070, 9780, 14400, 17500];
const CONVERSATION_MS = 21_800;
const SPEAK_MS = 1050;
const NOD_DELAY_MS = 440;
const NOD_MS = 750;
const BREATH_MS = 3500;
export function courtyardDialogue(plan: Pair, timeMs: number, online: number, slots: number) {
  const time = timeMs + plan.offset;
  const clock = time % CONVERSATION_MS;
  const pair = plan.visitors === 0 || online >= 3;
  const still = { action: 'idle' as const, elapsed: 0 };
  if (!slots) return still;
  if (pair) {
    for (let i = 0; i < LINES.length; i++) {
      const t = clock - LINES[i];
      if (t < 0) break;
      if (t >= NOD_DELAY_MS + NOD_MS) continue;
      const speaker = plan.second === (i % 2 === 1);
      if (speaker && t < SPEAK_MS) return { action: 'talk' as const, elapsed: t };
      if (slots > 1 && !speaker && t >= NOD_DELAY_MS && i % 3 !== 1) {
        return { action: 'idle' as const, elapsed: t - NOD_DELAY_MS };
      }
    }
  }
  if (slots === 1 && pair) return still;
  return { action: 'idle' as const, elapsed: NOD_MS + (time + (plan.second ? 1510 : 240)) % BREATH_MS };
}

/** Measured on the exported 32×48 poses. The trailing boot rises three
 * texels. The supporting boot must stay fixed in WORLD space for eight cels. */
const TRAILING_BOOT = [-4, -5, -5, -4, -2, 0, 2, 3];
export function courtyardFeet(frame: number, walking: boolean, flipped: boolean) {
  const phase = frame % 8;
  const unit = flipped ? -.5 : .5;
  return {
    near: unit * (walking ? 4 - phase : 3),
    far: unit * (walking ? TRAILING_BOOT[phase] : -3),
    airborne: walking && phase > 0,
    splash: walking && phase < 4 ? phase : -1,
  };
}
