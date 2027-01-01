import type { SessionUser } from '../../api';
import { SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { LiveHero } from '../avatar/LiveHero';
import { PixelIcon } from '../ui/PixelIcon';
import type { ArenaPair, ArenaPlayer, ArenaRoom } from './contract';

export function PlayerPortrait({ player, size = 80 }: { player?: ArenaPlayer; size?: 40 | 80 }) {
  if (player?.avatar) return <LiveHero className="saved-avatar-portrait" avatar={player.avatar} portrait />;
  // Journals created before the live stage can contain only the saved crop.
  return <SavedAvatarPortrait size={size} portrait={player?.portrait}
    missingLabel={player ? 'Портрет не выбран' : 'Место свободно'} />;
}

export const stage = { duel: 'Дуэль', semi: 'Полуфинал', final: 'Финал', teams: 'Команды' };
export const squads = ['Гроза', 'Солнце'];

export function clock(until: number | null, now: number) {
  const seconds = Math.max(0, Math.ceil(((until ?? now) - now) / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}

// The two weather symbols identify sides only. No weather data is inferred.
export function Crest({ side }: { side: number }) {
  return <svg className="arena-crest" viewBox="0 0 32 32" shapeRendering="crispEdges" aria-hidden="true">
    {side ? <>
      <path fill="#ffb72e" d="M14 0h4v5h-4zM14 27h4v5h-4zM0 14h5v4H0zM27 14h5v4h-5zM4 4h4v2h2v4H6V8H4zM22 22h4v2h2v4h-4v-2h-2zM22 6h2V4h4v4h-2v2h-4zM4 24h2v-2h4v4H8v2H4z"/>
      <path fill="#ff9b11" d="M12 7h8v2h3v3h2v8h-2v3h-3v2h-8v-2H9v-3H7v-8h2V9h3z"/>
      <path fill="#ffe865" d="M12 8h8v2h2v2h2v6h-2v3h-3v1h-7v-1h-2v-3H8v-6h2v-2h2z"/>
      <path fill="#fffecc" d="M12 10h6v2h-5v3h-3v-3h2z"/>
    </> : <>
      <path fill="#688de0" d="M1 15h2v-3h4V8h3V5h10v2h3v3h2v2h4v3h2v7h-2v2H3v-2H1z"/>
      <path fill="#c1e6ff" d="M1 15h2v-3h4V8h3V5h10v2h3v3h2v2h4v3h2v4h-3v2H4v-2H1z"/>
      <path fill="white" d="M3 15h2v-2h4V9h2V6h8v2h2v3h-5v2h-4v4H3z"/>
      <path fill="#184a9c" d="M15 14h8l-4 6h4l-12 12 3-9H9z"/>
      <path fill="#fff479" d="M16 15h5l-4 6h4l-8 8 3-7h-5z"/>
    </>}
  </svg>;
}

function markCount(pair: ArenaPair, round: number, side: number) {
  // The server exposes marks only after the round closes. In 2×2 the two
  // seats on each side are separated by two positions in the room roster.
  const marks = pair.review[round].correct;
  return marks.reduce<number>((total, mark, i) => total + Number(!!mark && i % 2 === side), 0);
}

function streak(pair: ArenaPair, side: number) {
  let n = 0;
  for (let r = pair.review.length - 1; r >= 0 && markCount(pair, r, side) > 0; r--) n++;
  return n;
}

export function Dashboard({ pair, room, user, cup, now }: {
  pair?: ArenaPair; room?: ArenaRoom | null; user: SessionUser; cup: boolean; now: number;
}) {
  const active = pair?.status === 'active';
  const waiting = room?.status === 'waiting';
  const teams = room?.mode === 'teams';
  const entries: (ArenaPlayer | undefined)[] = pair && room ? pair.seats.map(i => room.players[i])
    : room ? room.players : [{ name: user.displayName, avatar: user.avatar, portrait: user.avatarPortrait, left: false }];
  const side = (index: 0 | 1) => {
    const player = entries[index];
    const local = room ? teams ? index === room.me % 2 : (pair?.seats[index] ?? index) === room.me : index === 0;
    const state = player?.left ? 'Вышел из игры' : active ?
      (pair.submitted[index] ? 'Ответ принят' : local ? 'Решаете задание' : 'Решает задание') : pair ?
        (pair.winner === pair.seats[index] ? 'Победа' : 'Матч завершён') :
        player ? (local ? 'Ваш профиль' : 'В игре') : 'Свободное место';
    const possible = pair ? (teams ? 2 : 1) * pair.rounds : 0;
    return <div className={'arena-team ' + (index ? 'arena-red' : 'arena-blue')}>
      {!teams && (player?.avatar || player?.portrait) ? <PlayerPortrait player={player} /> : <Crest side={index} />}
      <div className="arena-team-name">
        <strong title={teams ? squads[index] : player?.name}>{teams ? squads[index] : player?.name || 'Соперник'}</strong>
        <small>{teams ? local ? 'Ваша команда' : 'Соперники' : (local && pair ? 'Вы · ' : '') + state}</small>
        {pair && <div className="arena-power" aria-hidden="true">
          <i style={{ width: pair.score[index] * 100 / possible + '%' }} />
        </div>}
      </div>
      {pair && <div className="arena-points" aria-label={'Очки — ' + pair.score[index]}>
        <b key={pair.score[index]}>{pair.score[index]}</b>
        <span aria-hidden="true">{Array.from({ length: possible }, (_, i) =>
          <i key={i} data-scored={pair.score[index] > i} />)}</span>
      </div>}
    </div>;
  };
  return <div className="arena-score">
    {side(0)}
    <div className="arena-timer">
      <span>{pair ? stage[pair.stage] : waiting ? 'Участники' : 'КН-01'}</span>
      <strong className={active && (pair.deadline ?? now) - now < 10000 ? 'arena-urgent' : ''}>
        {active ? clock(pair.deadline, now) : pair ? 'Итог' : waiting ? room.players.length + ' / ' + (cup ? 4 : 2) : cup ? 'Кубок' : '1 × 1'}
      </strong>
      {active && <span>Раунд {pair.round} из {pair.rounds}</span>}
    </div>
    {side(1)}
  </div>;
}

export function StationSide({ room, pair, side, openJournal }: { openJournal: () => void; room: ArenaRoom; pair: ArenaPair; side: 0 | 1 }) {
  const teams = pair.stage === 'teams';
  const seats = teams ? [side, side + 2] : [side];
  const won = streak(pair, side);
  return <aside className={'arena-station arena-side-' + side} aria-label={teams ? squads[side] : room.players[pair.seats[side]].name}>
    {room.mode !== 'duel' && <div className="arena-desks">
      {seats.map(index => {
        const seat = pair.seats[index];
        const player = room.players[seat];
        return <div key={seat} className="arena-place" data-mine={room.me === seat} data-sent={pair.submitted[index]}>
          {player.avatar || player.portrait ? <PlayerPortrait player={player} /> : <span className="arena-seat" aria-hidden="true">{player.name.slice(0,1)}</span>}
          <b title={player.name}>{player.name}</b>
          <small>{player.left ? 'Вышел' : pair.submitted[index] ? '✓ Принят' : seat === room.me ? 'Вы' : 'Решает'}</small>
        </div>;
      })}
    </div>}
    <div className="arena-run">
      <PixelIcon name={won ? 'trophy-star' : 'kn01'} size={32} alt="" />
      <span>{won ? 'Серия ×' + won : 'Верно ' + pair.score[side]}</span>
      <div aria-hidden="true">{Array.from({ length: pair.rounds }, (_, i) =>
        <i key={i} data-mark={i < pair.review.length ? markCount(pair, i, side) ? 'yes' : 'no' : ''} />)}</div>
    </div>
    {side ? <div className="arena-record">
      <button type="button" onClick={openJournal} aria-haspopup="dialog">Журнал {room.mode === 'duel' ? 'дуэли' : 'матча'} ›</button>
      {pair.review.map((review, i) => <div key={review.instanceId}><span>Раунд {review.round}</span>
        <b>+{markCount(pair, i, 0)}</b><b>+{markCount(pair, i, 1)}</b></div>)}
      <small>Принято {pair.submitted.filter(Boolean).length} из {pair.seats.filter((seat, i) => !room.players[seat].left || pair.submitted[i]).length}</small>
    </div> : <div className="arena-record">
      <button type="button" onClick={openJournal} aria-haspopup="dialog">Ваши ответы ›</button>
      {pair.review.map(review => {
        const correct = review.correct[pair.seats.indexOf(room.me)];
        return <div key={review.instanceId}><span>№ {review.round}</span>
          <b data-correct={String(correct)}>{correct === null ? 'Пропуск' : correct ? 'Верно' : 'Ошибка'}</b></div>;
      })}
      <small>{pair.submitted[pair.seats.indexOf(room.me)] ? 'Ответ принят' : pair.task?.response.kind === 'numeric' ? 'Введите число' : 'Выберите карту'}</small>
    </div>}
  </aside>;
}


export function Journal({ pair, room }: { pair: ArenaPair; room: ArenaRoom }) {
  return <div className="arena-logbook">
    <h2 id="arena-dialog-title">{room.mode === 'duel' ? 'Журнал дуэли' : 'Журнал матча'}</h2>
    <p>Во время просмотра отсчёт продолжается.</p>
    {pair.seats.map((seat, i) => <div key={seat}>
      <b className={'arena-squad-' + i % 2}>
        {pair.stage === 'teams' && squads[i % 2] + ' · '}{room.players[seat].name}{seat === room.me && ' (вы)'}
      </b>
      <span>{room.players[seat].left ? 'Вышел' : pair.submitted[i] ? 'Ответ принят' : 'Решает'}</span>
    </div>)}
    {pair.review.length === 0 && <p>Здесь появятся итоги завершённых раундов.</p>}
    {pair.review.map(review => <article key={review.instanceId}>
      <strong>Раунд {review.round} · {review.question}</strong>
      <p>Ваш ответ — {review.selected ?? 'нет'} · Верный ответ — {review.expected}</p>
    </article>)}
  </div>;
}
