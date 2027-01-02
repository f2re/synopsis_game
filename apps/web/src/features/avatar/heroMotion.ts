import type { HeroMotion, HeroPose } from '../../../../../assets/source/characters/hero-r16/paintHero.mjs';

const ease = (n: number) => {
  const t = Math.min(1, Math.max(0, n));
  return t * t * (3 - 2 * t);
};
const pulse = (time: number, start: number, end: number, ramp: number) =>
  ease((time - start) / ramp) * ease((end - time) / ramp);
const blinkAt = (t: number) => ease(t / 58) * ease((178 - t) / 103);
const frameFor = { idle: 0, walk: 0, think: 3, lose: 3, submit: 2, ready: 4, win: 5 };
const focus = (frame: number) => frame < 2 || frame === 3;
const round = Math.round;

// Local time drives the action. Breathing and blink intervals continue across
// prop changes, so quick successive answers don't restart the idle cycle.
export function sampleMotion(pose: HeroPose, seated: boolean, time: number, elapsed: number,
  typing: number, from?: HeroMotion): HeroMotion {
  const target = frameFor[pose];
  const beat = time % 7900;
  const look = pulse(beat, 670, 1840, 190) - pulse(beat, 4660, 5560, 220);
  const breathing = pulse(beat, 30, 3610, 1570) + pulse(beat, 4020, 7620, 1650);
  const progress = from ? ease((elapsed - 30) / 300) : 1;
  const blend = (start: number | undefined, end: number) =>
    round(start === undefined ? end : start + (end - start) * progress);
  const step = pose === 'walk' ? Math.sin(elapsed * Math.PI / 500) : 0;
  const adjust = !seated && pose === 'idle' ? pulse(beat, 2160, 3200, 310) : 0;
  const response = from ? pulse(elapsed, 0, 190, 95) - pulse(elapsed, 190, 470, 140) : 0;
  const nod = seated ? (pose === 'lose' ? 2 : pose === 'win' ? -1 : 0)
    : target >= 4 ? -2 : target === 3 ? 2 : adjust * 2;
  const expression = seated && focus(target) ? 'focus' : target === 5 || (!seated && target === 4) ? 'joy' : 'heads';
  const changed = from && from.expression !== expression;
  const blink = Math.max(blinkAt(beat - 2610), blinkAt(beat - 5970), blinkAt(beat - 6260),
    changed ? blinkAt(elapsed - 34) : 0, pose === 'lose' ? pulse(elapsed, 60, 780, 125) : 0);
  const state: HeroMotion = {
    breath: round(2 * breathing),
    headX: blend(from?.headX, pose === 'walk' ? step : look * (seated ? 1 : 2)),
    headY: blend(from?.headY, nod + .64 * Math.sin(time * Math.PI / 1975)) +
      round(response + step * step),
    blink: round(blink * 8) / 8,
    gazeX: round(look), gazeY: Number(adjust > .1 || pose === 'think'),
    gesture: adjust > .63,
    expression,
  };
  if (from?.expression && elapsed < 105) state.expression = from.expression;
  if (seated) {
    const old = from?.deskFrame ?? target;
    // Unfold a raised arm before lifting both hands. Release a chin rest
    // through the keyboard pose before extending the submitting hand.
    let frame = target || typing;
    if (from && elapsed < 110) frame = old;
    else if (from && elapsed < 225 && target !== old) {
      if (target === 5 || old === 5) frame = 4;
      else if ((target === 3 || old === 3) && old >= 2 && target >= 2) frame = 0;
      else if ((target === 4 && old < 2) || (old === 4 && target < 2)) frame = 2;
    }
    state.deskFrame = frame;
    state.seatX = blend(from?.seatX, [7,7,8,5,1,0][target]);
    state.seatY = blend(from?.seatY, target === 2 ? 8 : 10);
  }
  return state;
}
