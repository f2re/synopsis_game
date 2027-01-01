import { useEffect, useState } from 'react';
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

// Idle, step towards centre, look up, step back. No UI-frame polling.
function useFootwork(seat: number, enabled: boolean) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (min-width:990px) and (min-height:550px)');
    const settings = document.documentElement;
    let timer: number;
    function restart() {
      window.clearTimeout(timer);
      setStep(0);
      if (document.hidden || !motion.matches || settings.dataset.lowPower === 'true' || settings.dataset.reducedMotion === 'true') return;
      const durations = [3800 + seat * 1050, 900, 3500 + seat * 470, 900];
      function advance(i: number) {
        setStep(i);
        timer = window.setTimeout(() => advance((i + 1) % 4), durations[i]);
      }
      advance(0);
    }
    const observer = new MutationObserver(restart);
    observer.observe(settings, { attributeFilter: ['data-low-power', 'data-reduced-motion'] });
    document.addEventListener('visibilitychange', restart);
    motion.addEventListener('change', restart);
    restart();
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', restart);
      motion.removeEventListener('change', restart);
    };
  }, [enabled, seat]);
  return enabled ? step : 0;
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
  const step = useFootwork(seat, !seated && !cue.reaction && reaction === 'idle' && pair?.status !== 'finished');
  const pose = step === 1 || step === 3 ? 'walk' : reaction;
  const threeQuarter = !seated && pose !== 'walk';
  const direction = threeQuarter ? 'down' : Boolean(side) !== (step === 3) ? 'left' : 'right';
  return <div className="arena-actor" data-seat={seat} data-side={side} data-desk={seated} data-pose={pose}
    data-stroll={step === 1 || step === 2} data-mirror={threeQuarter && side === 1}>
    <LiveHero avatar={avatar} seated={seated} pose={pose} direction={direction} phase={seat * 9} className="arena-hero" />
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
