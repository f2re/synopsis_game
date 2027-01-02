import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AvatarProfile, SessionUser } from '../../api';
import { LiveHero } from '../avatar/LiveHero';
import type { ArenaPair, ArenaRoom } from './contract';
import type { useArenaPerformance } from './useArenaPerformance';
import './contestants.css';

type Cue = ReturnType<typeof useArenaPerformance>;

// The hall guide appears only before a room exists. An unoccupied seat in
// a real match always stays empty. The guide never enters the roster.
const guide: AvatarProfile = {
  characterId: 'varya', skinTone: 'skin.warm', hair: 'hair.long', hairColor: 'haircolor.auburn', headwear: 'headwear.none',
  top: 'top.field-jacket', bottom: 'bottom.jeans', footwear: 'footwear.boots', backpack: 'backpack.city',
  heldItem: 'held.none', companion: 'companion.none', badge: 'badge.meteo',
};

// The turn and settling poses are stationary. Only the two walk cycles move
// the feet. Finish each cycle on its CSS landing event, including after a pause.
type Mark = 'home' | 'turnIn' | 'advance' | 'landIn' | 'near' | 'turnOut' | 'retreat' | 'landOut';
const rests: Partial<Record<Mark, [Mark, number, number]>> = {
  home: ['turnIn', 3300, 950], turnIn: ['advance', 160, 0], landIn: ['near', 180, 0],
  near: ['turnOut', 3500, 470], turnOut: ['retreat', 160, 0], landOut: ['home', 180, 0],
};

function useFootwork(seat: number, seated: boolean, paused: boolean) {
  const [mark, setMark] = useState<Mark>('home');
  const [enabled, setEnabled] = useState(false);
  useLayoutEffect(() => {
    setMark('home');
    if (seated) { setEnabled(false); return; }
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (min-width:990px) and (min-height:550px)');
    const settings = document.documentElement;
    function restart() {
      setMark('home');
      setEnabled(!document.hidden && motion.matches && settings.dataset.lowPower !== 'true' && settings.dataset.reducedMotion !== 'true');
    }
    const observer = new MutationObserver(restart);
    observer.observe(settings, { attributeFilter: ['data-low-power', 'data-reduced-motion'] });
    document.addEventListener('visibilitychange', restart);
    motion.addEventListener('change', restart);
    restart();
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', restart);
      document.removeEventListener('visibilitychange', restart);
    };
  }, [seat, seated]);

  useEffect(() => {
    const rest = rests[mark];
    if (!enabled || paused || !rest) return;
    const [next, delay, stagger] = rest;
    const timer = window.setTimeout(() => setMark(next), delay + seat * stagger);
    return () => window.clearTimeout(timer);
  }, [mark, enabled, paused, seat]);

  function land() {
    if (mark === 'advance') setMark('landIn');
    if (mark === 'retreat') setMark('landOut');
  }
  return { mark, land };
}

function gesture(pair: ArenaPair | undefined, index: number, cue: Cue) {
  if (!pair) return 'idle';
  if (cue.reaction === 'finish') {
    if (pair.winner === null || pair.reason === 'forfeit' || pair.reason === 'lot' || pair.reason === 'timeout') return 'submit';
    return pair.winner === (pair.stage === 'teams' ? index % 2 : pair.seats[index]) ? 'win' : 'lose';
  }
  if (pair.status === 'finished') return 'idle';
  if (pair.submitted[index]) return 'submit';
  if (cue.reaction === 'round') {
    const mark = pair.review.at(-1)?.correct[index];
    if (mark === true) return 'ready';
    if (mark === false) return 'think';
    if (mark === null) return 'submit';
  }
  return 'idle';
}

function Contestant({ avatar, seat, index, pair, seated, cue }: {
  avatar: AvatarProfile; seat: number; index: number; pair?: ArenaPair; seated: boolean; cue: Cue;
}) {
  const side = index % 2;
  const reaction = gesture(pair, index, cue);
  const paused = !!cue.reaction || reaction !== 'idle' || pair?.status === 'finished';
  const { mark, land } = useFootwork(seat, seated, paused);
  const walking = !paused && (mark === 'advance' || mark === 'retreat');
  const pose = walking ? 'walk' : reaction;
  const actor = useRef<HTMLDivElement>(null);
  // CSS owns travel, including pauses and late frames. Sample its actual
  // clock instead of letting the legs start a second cycle on a busy device.
  const stepClock = useMemo(() => {
    if (!walking) return;
    let stride: Animation | undefined;
    return () => {
      stride ??= actor.current?.getAnimations().find(animation =>
        'animationName' in animation && animation.animationName === 'arena-stride');
      const time = stride?.currentTime;
      return typeof time === 'number' ? Math.min(time, 1000) : undefined;
    };
  }, [walking, mark]);
  // Keep every standing pose facing the action. In particular, the returning
  // player steps backwards rather than mirroring a loaded canvas mid-stride.
  const profile = !paused && mark !== 'home' && mark !== 'near';
  const direction = seated ? (side ? 'left' : 'right') : profile ? 'right' : 'down';
  return <div ref={actor} className="arena-actor" data-seat={seat} data-side={side} data-desk={seated} data-pose={pose}
    data-mark={mark} data-mirror={!seated && side === 1}
    onAnimationEnd={event => {
      if (event.target === event.currentTarget && event.animationName === 'arena-stride') land();
    }}>
    <LiveHero avatar={avatar} seated={seated} pose={pose} direction={direction} stepClock={stepClock} reverseStep={walking && mark === 'retreat'}
      phase={seat * 9} className="arena-hero" />
    {seated && <div className="arena-terminal"><i /></div>}
  </div>;
}

export function Contestants({ user, cup, room, pair, cue }: {
  user: SessionUser; cup: boolean; room?: ArenaRoom | null; pair?: ArenaPair; cue: Cue;
}) {
  const seats = pair?.seats ?? room?.players.map((_, index) => index) ?? [0, 1];
  // Hold the previous blocking for the reaction. Exchange the performers
  // while occluded. The desk itself stays anchored to its position on stage.
  const round = (pair?.round ?? 1) - (cue.transfer === 'out' ? 1 : 0);
  return <div className="arena-cast" aria-hidden="true" data-transfer={cue.transfer} data-reaction={cue.reaction}>
    {seats.map((seat, index) => {
      const player = room?.players[seat];
      const avatar = room ? player?.avatar ?? (seat === room.me ? user.avatar : undefined) : seat ? guide : user.avatar;
      if (!avatar || player?.left) return null;
      const partner = room?.players[seats[index ^ 2]];
      const seated = !cup || (!!partner && !partner.left && Math.floor(index / 2) === round % 2);
      const role = seated ? 'desk' : 'floor';
      return <Contestant key={pair?.stage === 'teams' ? role + index % 2 : seat + '-' + (pair?.stage ?? 'lobby')}
        avatar={avatar} seat={seat} index={index} pair={pair} seated={seated} cue={cue} />;
    })}
  </div>;
}
