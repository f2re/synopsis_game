import { useEffect, useState } from 'react';
import type { AvatarProfile, SessionUser } from '../../api';
import { LiveHero } from '../avatar/LiveHero';
import type { ArenaPair, ArenaRoom } from './contract';
import './contestants.css';

// The hall guide appears only before a room exists. An unoccupied seat in
// a real match always stays empty. The guide never enters the roster.
const guide: AvatarProfile = {
  skinTone: 'skin.light', hair: 'hair.long', hairColor: 'haircolor.auburn', headwear: 'headwear.goggles',
  top: 'top.sweater', bottom: 'bottom.jeans', footwear: 'footwear.boots', backpack: 'backpack.none',
  heldItem: 'held.map-folder', companion: 'companion.none', badge: 'badge.meteo',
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

function Contestant({ avatar, seat, side, index, pair, seated }: {
  avatar: AvatarProfile; seat: number; side: number; index: number; pair?: ArenaPair; seated: boolean;
}) {
  const last = pair?.review.at(-1);
  const [settled, setSettled] = useState<number>();
  useEffect(() => {
    if (!last || pair?.status !== 'active') return;
    const timer = window.setTimeout(() => setSettled(last.round), 1700);
    return () => window.clearTimeout(timer);
  }, [last?.round, pair?.status]);
  const mark = last && last.round !== settled ? last.correct[index] : undefined;
  const won = pair?.winner === (pair?.stage === 'teams' ? side : seat);
  const submitted = pair?.submitted[index] && pair.status === 'active';
  const step = useFootwork(seat, !seated && !submitted && pair?.status !== 'finished' && mark === undefined);
  const pose = step === 1 || step === 3 ? 'walk' : !pair ? 'idle' : pair.status === 'finished' ? won ? 'win' : 'idle'
    : submitted ? 'ready' : mark === true ? 'win' : mark === false ? 'think'
    : pair.round % 2 ? 'think' : 'ready';
  return <div className="arena-actor" data-stroll={step === 1 || step === 2} data-seat={seat} data-side={side} data-desk={seated} data-pose={pose}>
    <LiveHero avatar={avatar} seated={seated} pose={pose}
      direction={pose === 'win' || submitted || step === 2 ? 'down' : Boolean(side) !== (step === 3) ? 'left' : 'right'} className="arena-hero" />
    {seated && <div className="arena-terminal"><i /></div>}
  </div>;
}

export function Contestants({ user, cup, room, pair }: {
  user: SessionUser; cup: boolean; room?: ArenaRoom | null; pair?: ArenaPair;
}) {
  // An eliminated spectator sees the finalists on stage, even while the
  // personal review still describes their own semi-final.
  const match = room?.pairs.find(p => p.stage === 'final') ?? pair;
  const seats = match?.seats ?? room?.players.map((_, index) => index) ?? [0, 1];
  const round = match?.round ?? 1;
  return <div className="arena-cast" aria-hidden="true" data-step={round % 2}>
    {seats.map((seat, index) => {
      const player = room?.players[seat];
      const avatar = room ? player?.avatar ?? (seat === room.me ? user.avatar : undefined) : seat ? guide : user.avatar;
      if (!avatar || player?.left) return null;
      const side = index % 2;
      const partner = room?.players[seats[index ^ 2]];
      const seated = !cup || (!!partner && !partner.left && Math.floor(index / 2) === round % 2);
      return <Contestant key={seat + '-' + (match?.stage ?? 'lobby')} avatar={avatar}
        seat={seat} index={index} side={side} pair={match} seated={seated} />;
    })}
  </div>;
}
