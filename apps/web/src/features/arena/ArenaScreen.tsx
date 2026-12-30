import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import type { SessionUser, ShiftTask } from '../../api';
import { SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { levelOneAnswer, newStudyRequestId, toggleLevelOneSign } from '../levelOne/levelOneModel';
import { SynopticChart } from '../map/SynopticChart';
import { PixelIcon } from '../ui/PixelIcon';
import type { ArenaAction, ArenaMode, ArenaPair, ArenaPlayer, ArenaRoom } from './contract';
import { Stadium } from './Stadium';
import { useArena } from './useArena';
import './arena.css';

interface ArenaProps {
  user: SessionUser;
  mode: ArenaMode;
  onBack: () => void;
}

type Send = (action: ArenaAction) => Promise<boolean>;

const title = { duel: 'Синоптическая дуэль', cup: 'Турнирный зал' };
const stage = { duel: 'Дуэль', semi: 'Полуфинал', final: 'Финал' };
const reasons = {
  score: 'По результатам ответов',
  forfeit: 'Выход из матча',
  draw: 'Равный результат',
  timeout: 'Один участник пропустил все задания',
  tiebreak: 'По времени верных ответов',
  lot: 'По жребию после двух дополнительных раундов',
};

function clock(until: number | null, now: number) {
  const seconds = Math.max(0, Math.ceil(((until ?? now) - now) / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}

function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={'arena-panel ' + className}>{children}</section>;
}

function Dialog({ children, close }: { children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog className="arena-panel arena-modal" ref={ref} onCancel={close} aria-labelledby="arena-dialog-title">
    {children}
  </dialog>;
}

function Dashboard({ pair, room, user, cup, now }: {
  pair?: ArenaPair; room?: ArenaRoom | null; user: SessionUser; cup: boolean; now: number;
}) {
  const active = pair?.status === 'active';
  const waiting = room?.status === 'waiting';
  const entries: (ArenaPlayer | undefined)[] = pair && room ? pair.seats.map(i => room.players[i])
    : room ? room.players : [{ name: user.displayName, portrait: user.avatarPortrait, left: false }];
  const side = (index: 0 | 1) => {
    const player = entries[index];
    const local = room ? (pair?.seats[index] ?? index) === room.me : index === 0;
    const state = player?.left ? 'Вышел из игры' : active ?
      (pair.submitted[index] ? 'Ответ принят' : local ? 'Решаете задание' : 'Решает задание') : pair ?
        (pair.winner === pair.seats[index] ? 'Победа' : 'Матч завершён') :
        player ? (local ? 'Ваш профиль' : 'В игре') : 'Свободное место';
    return <div className={'arena-team ' + (index ? 'arena-red' : 'arena-blue')}>
      <SavedAvatarPortrait size={40} portrait={player?.portrait} missingLabel={player ? 'Портрет не выбран' : 'Место свободно'} />
      <div className="arena-team-name">
        <strong title={player?.name}>{player?.name || 'Соперник'}</strong>
        <small>{local && pair ? 'Вы · ' : ''}{state}</small>
      </div>
      {pair && <div className="arena-points" aria-label={'Очки — ' + pair.score[index]}>
        <b>{pair.score[index]}</b>
        <span aria-hidden="true">{Array.from({ length: pair.rounds }, (_, i) =>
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


const ArenaChart = memo(function ArenaChart() {
  return <div className="arena-chart" aria-hidden="true"><SynopticChart compact /></div>;
});

function Entry({ mode, busy, send }: { mode: ArenaMode; busy: boolean; send: Send }) {
  const [code, setCode] = useState('');
  const cup = mode === 'cup';
  return <Panel className="arena-entry">
    <ArenaChart />
    <div className="arena-intro">
      <h2>{cup ? 'Кубок группы' : 'Вызов сопернику'}</h2>
      <p>{cup ? 'Четыре участника, два полуфинала и финал.' : 'Два участника решают одинаковые задания.'}<br />
        Три раунда по 45 секунд. За верный ответ — одно очко.</p>
      <button className="arena-gold" disabled={busy} onClick={() => void send({ action: 'create', mode, requestId: newStudyRequestId() })}>
        {cup ? 'Создать турнир' : 'Создать дуэль'}
      </button>
    </div>
    <form className="arena-join" onSubmit={event => {
      event.preventDefault();
      if (code.length === 6 && !busy) void send({ action: 'join', code, requestId: newStudyRequestId() });
    }}>
      <label htmlFor="arena-code">Есть код игры?</label>
      <input autoComplete="off" spellCheck={false} id="arena-code" value={code} placeholder="6 знаков"
        aria-label="Код игры" disabled={busy} onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} />
      <button disabled={busy || code.length !== 6}>Войти по коду</button>
    </form>
  </Panel>;
}

function Waiting({ room, now }: { room: ArenaRoom; now: number }) {
  const [notice, setNotice] = useState('');
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(room.code);
      setNotice('Код скопирован');
    } catch {
      setNotice('Выделите код и скопируйте вручную');
    }
  }
  return <Panel className="arena-wait">
    <h2>Пригласите участников своей группы</h2>
    <p>Игра начнётся, как только все войдут по коду.</p>
    <div className="arena-invite">
      <strong>{room.code}</strong>
      <button onClick={copyCode}>Скопировать код</button>
    </div>
    <p role="status">{notice || 'Время на сбор игроков — ' + clock(room.expiresAt, now)}</p>
    {room.mode === 'cup' && <div className="arena-roster">{[0, 1, 2, 3].map(index => {
      const player = room.players[index];
      return <div key={index}>
        <SavedAvatarPortrait size={40} portrait={player?.portrait} missingLabel={player ? 'Портрет не выбран' : 'Место свободно'} />
        <span title={player?.name}>{player?.name || 'Ожидание'}</span>
      </div>;
    })}</div>}
  </Panel>;
}

function Round({ task, room, locked, waiting, send }: {
  task: ShiftTask; room: ArenaRoom; locked: boolean; waiting: boolean; send: Send;
}) {
  const [numeric, setNumeric] = useState('');
  const [choiceIndex, setChoiceIndex] = useState<number | null>(null);
  const answer = levelOneAnswer(task, { numeric, choiceIndex });
  const number = task.response.kind === 'numeric';
  const disabled = locked || waiting;
  const encoded = task.payload?.encoded;
  return <Panel className="arena-round">
    <form aria-label="Ответ на задание" onSubmit={event => {
      event.preventDefault();
      if (!locked && !waiting && answer) void send({ action: 'answer', code: room.code, instanceId: task.instanceId, answer });
    }}>
      <div className="arena-signal">
        <ArenaChart />
        <div className="arena-readout">
          <PixelIcon name="kn01" size={32} alt="" />
          {encoded && <strong>{encoded}</strong>}
          <span>{task.payload?.group ? 'Группа ' + task.payload.group : 'КН-01'}</span>
        </div>
      </div>
      <h2 aria-live="polite">{task.question}</h2>
      {number ? <div className="arena-numeric">
          <label htmlFor="arena-answer">Ответ{task.response.unit && ', ' + task.response.unit}</label>
          <button type="button" aria-label="Сменить знак" disabled={disabled} onClick={() => {
            setNumeric(toggleLevelOneSign(numeric)); document.getElementById('arena-answer')?.focus();
          }}>±</button>
          <input autoFocus type="text" id="arena-answer" inputMode="decimal" autoComplete="off" value={numeric}
            disabled={disabled} maxLength={24} onChange={event => setNumeric(event.target.value)} />
        </div> : <fieldset className="arena-options" disabled={disabled} aria-label="Варианты ответа">
          {task.payload?.options?.map(option => <label key={option.id}>
            <input type="radio" name="arena-choice" onChange={() => setChoiceIndex(option.id)} checked={choiceIndex === option.id} />
            {option.label}
          </label>)}
        </fieldset>}
      {waiting ? <p className="arena-accepted" role="status">Ответ принят. Ждём соперника.</p> :
        <button className="arena-gold" disabled={!answer || locked}>Отправить ответ</button>}
    </form>
  </Panel>;
}

function Bracket({ room }: { room: ArenaRoom }) {
  return <Panel className="arena-bracket">
    {[0, 1, 2].map(index => {
      const pair = room.pairs[index];
      return <div key={index}>
        <strong>{index < 2 ? 'Полуфинал ' + (index + 1) : 'Финал'}</strong>
        {pair ? pair.seats.map((seat, i) => <div className={pair.winner === seat ? 'arena-winning' : ''} key={seat}>
          <span title={room.players[seat].name}>{room.players[seat].name}</span><b>{pair.score[i]}</b>
        </div>) : <span>Победители полуфиналов</span>}
      </div>;
    })}
  </Panel>;
}

function Results({ room, pair }: { room: ArenaRoom; pair?: ArenaPair }) {
  const closed = room.status === 'finished';
  const latest = room.pairs.at(-1);
  const shared = latest?.stage === 'final' && latest.reason === 'draw';
  const label = room.status === 'expired' ? 'Время сбора истекло' :
    closed && room.mode === 'cup' ? (shared ? 'Победу разделили финалисты' : room.winner === null ? 'Турнир без победителя'
      : 'Кубок получает ' + room.players[room.winner].name)
      : pair?.winner === room.me ? 'Вы победили' : pair?.reason === 'draw' ? 'Ничья' :
        pair?.winner != null ? 'Победа — ' + room.players[pair.winner].name : 'Матч завершён';
  return <Panel className="arena-results">
    <h2 role="status">{label}</h2>
    {!closed && room.status === 'active' && <p>{pair?.winner === room.me ? 'Финал начнётся автоматически после второго полуфинала.' : 'Турнир продолжается. Следите за счётом.'}</p>}
    {room.pairs.filter(match => match.seats.includes(room.me) && match.status === 'finished').map(match => {
      const own = match.seats.indexOf(room.me);
      return <div key={match.stage}>
        <p>{stage[match.stage]} · {match.score.join(' : ')} · {match.reason === 'timeout' && match.winner === null ? 'Оба участника пропустили все задания' : match.reason && reasons[match.reason]}
          {match.round > 3 && ' · Время верных ответов ' + match.seconds.join(' / ') + ' с'}</p>
        {match.review.length > 0 && <details>
          <summary>Разбор ответов ({match.review.length})</summary>
          {match.review.map(item => <article key={item.instanceId}>
            <strong>{item.round}. {item.question}</strong>
            <p>{item.correct[own] === null ? 'Пропуск' : item.correct[own] ? 'Верно' : 'Ошибка'} · Ваш ответ — {item.selected ?? 'нет'} · Верный ответ — {item.expected}</p>
            <p>{item.explanation}</p>
            {item.sources.map(source => <small key={source.sourceId + source.locator}>{source.sourceId} · {source.locator}</small>)}
          </article>)}
        </details>}
      </div>;
    })}
  </Panel>;
}

export function ArenaScreen({ user, mode, onBack }: ArenaProps) {
  const { room, now, request, busy, error, unavailable } = useArena();
  const [dialog, setDialog] = useState<'exit' | 'waiting' | 'rules' | null>(null);
  const actual = room?.mode ?? mode;
  const cup = actual === 'cup';
  const pair = room?.pairs.filter(item => item.seats.includes(room.me)).at(-1);
  const active = room?.status === 'active' && pair?.status === 'active';
  const waiting = room?.status === 'waiting';
  const playing = active || (room?.status === 'active' && pair?.winner === room.me);
  const sent = pair && room && pair.submitted[pair.seats.indexOf(room.me)];
  const latest = pair?.review.at(-1);
  const close = () => setDialog(null);
  async function leave(back: boolean, cancelWaiting = false) {
    close();
    if (cancelWaiting && room?.status !== 'waiting') return;
    const left = !room || await request(cancelWaiting
      ? { action: 'cancelWaiting', code: room.code }
      : { action: 'leave', code: room.code });
    if (left && back) onBack();
  }
  useEffect(() => { setDialog(null); }, [room?.status, pair?.stage]);
  return <main className="arena-screen" data-mode={actual} aria-labelledby="arena-title">
    <Stadium cup={cup} />
    <div className="arena-lights" aria-hidden="true" />
    <header className="arena-header">
      <button disabled={!!busy} onClick={() => waiting ? setDialog('waiting') : playing ? setDialog('exit') : void leave(true)}>← На станцию</button>
      <h1 id="arena-title"><PixelIcon name={cup ? 'trophy-gold' : 'trophy-star'} size={64} alt="" />{title[actual]}</h1>
      <button onClick={() => setDialog('rules')}>Правила</button>
    </header>
    <div className="arena-body">
      {room !== undefined && <Dashboard pair={pair} room={room} user={user} cup={cup} now={now} />}
      {(error || unavailable) && <div className="arena-alert" role="alert">
        {unavailable ? 'Связь прервана. Обновляем состояние игры…' : error}
        <button disabled={!!busy} onClick={() => void request()}>Обновить</button>
        {room && <button onClick={onBack}>Вернуться без выхода из игры</button>}
      </div>}
      {room === undefined ? !error && !unavailable && <Panel><p role="status">Подключаемся к залу…</p></Panel> :
        !room ? <Entry mode={mode} busy={!!busy || unavailable} send={request} /> :
        waiting ? <Waiting room={room} now={now} /> :
        active ? pair.task ? <Round key={pair.task.instanceId} task={pair.task} room={room} waiting={!!sent}
          locked={!!busy || unavailable || now >= (pair.deadline ?? 0)} send={request} />
          : <Panel><p role="status">{sent ? 'Ответ принят. Ждём соперника.' : 'Получаем задание…'}</p></Panel>
          : <Results room={room} pair={pair} />}
      {active && latest && <div className="arena-previous" role="status">Раунд {latest.round} · {
        latest.correct[pair.seats.indexOf(room.me)] === null ? 'Пропуск' : latest.correct[pair.seats.indexOf(room.me)] ? 'Верно' : 'Ошибка'
      } · Верный ответ — {latest.expected}</div>}
      {room && cup && room.pairs.length > 0 && <Bracket room={room} />}
      {room && !playing && !waiting && <button className="arena-gold" disabled={!!busy} onClick={() => void leave(false)}>
        {room.status === 'active' ? 'Покинуть турнир' : 'Новая игра'}
      </button>}
    </div>
    {dialog && (dialog !== 'waiting' || waiting) && <Dialog close={close}>
      {dialog === 'rules' ? <>
        <h2 id="arena-dialog-title">{title[actual]}</h2>
        <p>Играют участники одной группы. Создайте комнату и передайте её код остальным. Как только все войдут, начнётся первый раунд.</p>
        <p>В каждой паре три задания КН-01. На каждое — 45 секунд и одна попытка. Верный ответ приносит одно очко.</p>
        {cup ? <p>Победители двух полуфиналов выходят в финал. При ничьей даётся четвёртое задание. Затем сравнивается время верных ответов с порогом две секунды. Если равенство сохраняется, в полуфинале будет пятое задание, затем жребий. В финале победу делят.</p>
          : <p>При равном счёте — ничья.</p>}
        <p>При нулевом счёте игрок, сделавший хотя бы одну попытку, обходит соперника без ответов. Если оба пропустили все задания, победителя нет. Игра не влияет на учебный рейтинг.</p>
        <button className="arena-gold" onClick={close}>Понятно</button>
      </> : <>
        <h2 id="arena-dialog-title">{dialog === 'waiting' ? 'Покинуть комнату?' : 'Сдаться и выйти?'}</h2>
        <p>{dialog === 'waiting' ? 'Ваше место освободится для другого участника.' : 'Продолжить этот матч после выхода будет нельзя.'}</p>
        <div className="arena-confirm">
          <button className="arena-gold" onClick={close}>Остаться</button>
          <button onClick={() => void leave(true, dialog === 'waiting')}>{dialog === 'waiting' ? 'Покинуть комнату' : 'Сдаться'}</button>
        </div>
      </>}
    </Dialog>}
  </main>;
}
