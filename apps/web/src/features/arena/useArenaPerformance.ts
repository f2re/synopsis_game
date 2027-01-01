import { useLayoutEffect, useRef, useState } from 'react';
import type { ArenaPair, ArenaRoom } from './contract';

type Cue = { reaction?: 'round' | 'finish'; transfer?: 'out' | 'in'; finale?: boolean };

function canTransfer() {
  const settings = document.documentElement.dataset;
  return settings.lowPower !== 'true' && settings.reducedMotion !== 'true' &&
    matchMedia('(prefers-reduced-motion: no-preference) and (min-width:990px) and (min-height:550px)').matches;
}

/** Only live edges can start a gesture. Reconnects, repeated polls, a new
 * bracket and tab restoration establish a baseline instead of replaying it.
 * The controls always follow the latest authoritative room immediately. */
export function useArenaPerformance(room: ArenaRoom | null | undefined, match: ArenaPair | undefined, unavailable: boolean) {
  const [cue, setCue] = useState<Cue>({});
  const previous = useRef<{ key: string; match: ArenaPair } | null>(null);
  const timers = useRef<number[]>([]);
  function clear() {
    timers.current.forEach(timer => window.clearTimeout(timer));
    timers.current = [];
  }
  useLayoutEffect(() => {
    const reset = () => { previous.current = null; clear(); setCue({}); };
    document.addEventListener('visibilitychange', reset);
    return () => {
      document.removeEventListener('visibilitychange', reset);
      clear();
      previous.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const last = previous.current;
    const key = room && match ? [room.code, match.stage, ...match.seats].join('/') : '';
    previous.current = room && match && !document.hidden && !unavailable ? { key, match } : null;
    if (!match || !previous.current || last?.key !== key || match.round > last.match.round + 1) {
      clear();
      setCue({});
      return;
    }
    const finish = last.match.status === 'active' && match.status === 'finished';
    const result = match.review.at(-1);
    const reviewed = result && result.instanceId !== last.match.review.at(-1)?.instanceId;
    if (!finish && !reviewed) return;
    clear();
    if (finish) {
      const finale = room?.status === 'finished' && room.winner !== null &&
        (match.reason === 'score' || match.reason === 'tiebreak');
      setCue({ reaction: 'finish', finale });
      timers.current.push(window.setTimeout(() => setCue({ finale }), 1400));
      if (finale) timers.current.push(window.setTimeout(() => setCue({}), 4100));
      return;
    }
    const swap = match.stage === 'teams' && match.round !== last.match.round && canTransfer() &&
      match.seats.every(seat => !room?.players[seat]?.left);
    setCue({ reaction: 'round', transfer: swap ? 'out' : undefined });
    if (swap) timers.current.push(window.setTimeout(() => setCue({ reaction: 'round', transfer: 'in' }), 580));
    timers.current.push(window.setTimeout(() => setCue({}), swap ? 1040 : 900));
  }, [room, match, unavailable]);

  return cue;
}
