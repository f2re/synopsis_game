import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import type { SessionUser, ShiftTask } from '../../api';
import { levelOneAnswer, newStudyRequestId, toggleLevelOneSign } from '../levelOne/levelOneModel';
import { paintTerrain } from '../map/terrain';
import { SynopticChart } from '../map/SynopticChart';
import { PixelIcon } from '../ui/PixelIcon';
import { PixelScrollArea } from '../ui/PixelScrollArea';
import type { ArenaAction, ArenaMode, ArenaPair, ArenaRoom } from './contract';
import { clock, Dashboard, Journal, PlayerPortrait, squads, stage, StationSide } from './MatchBoard';
import { useArena } from './useArena';
import { useArenaPerformance } from './useArenaPerformance';
import { Stadium } from './Stadium';
import { Contestants } from './Contestants';
import './arena.css';
import './match.css';

interface ArenaProps {
  user: SessionUser;
  mode: ArenaMode;
  onBack: () => void;
}

type Send = (action: ArenaAction) => Promise<boolean>;

const title = { duel: 'Синоптическая дуэль', cup: 'Турнирный зал', teams: 'Турнирный зал' };

const reasons = {
  score: 'По результатам ответов',
  forfeit: 'Выход из матча',
  draw: 'Равный результат',
  timeout: 'Один участник пропустил все задания',
  tiebreak: 'По времени верных ответов',
  lot: 'По жребию после двух дополнительных раундов',
};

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
    <PixelScrollArea className="arena-modal-scroll" label="Матч">{children}</PixelScrollArea>
  </dialog>;
}

const ArenaChart = memo(function ArenaChart() {
  return <div className="arena-chart" aria-hidden="true"><SynopticChart compact /></div>;
});

/** A schematic relay network, never a second source of observations.
 * A lit node identifies the current round. The actual message stays in HTML. */
const RelayChart = memo(function RelayChart({ round }: { round: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (canvas.current) paintTerrain(canvas.current); }, []);
  const sites = [[95,195], [293,293], [513,227], [706,268], [885,146]];
  return <div className="arena-chart relay-chart" aria-hidden="true">
    <canvas ref={canvas} width={1000} height={410} />
    <svg viewBox="0 0 1000 410" preserveAspectRatio="xMidYMid slice">
      <g fill="none" stroke="#ffe9ae" opacity=".84" strokeWidth="2">
        {[66,104,141,184].map(r => <ellipse key={r} cx="795" cy="60" rx={r*1.62} ry={r} />)}
        <path d="M-15 164Q337 26 491 297T890 393 M-15 221Q240 72 433 326T790 443" />
      </g>
      <polyline points={sites.map(p => p.join(',')).join(' ')} stroke="#08204a" strokeWidth="10" fill="none" />
      <polyline points={sites.map(p => p.join(',')).join(' ')} stroke="white" strokeWidth="5" strokeDasharray="12 7" fill="none" />
      {sites.map(([x,y],i) => <g transform={'translate('+x+' '+y+')'} key={x}>
        {round===i+1 && <circle r="48" fill="#ffba4290" stroke="#ffe559" strokeWidth="5" />}
        <circle r="30" fill={round===i+1 ? '#ffb53c' : '#092854'} stroke="white" strokeWidth="4" />
        <text fill={round===i+1 ? '#071931' : 'white'} fontSize="37" fontWeight="bold" textAnchor="middle" y="13">{i+1}</text>
      </g>)}
    </svg>
  </div>;
});

function Entry({ mode, busy, send }: { mode: ArenaMode; busy: boolean; send: Send }) {
  const [code, setCode] = useState('');
  const cup = mode !== 'duel';
  return <Panel className="arena-entry">
    <ArenaChart />
    <div className="arena-games"><div className="arena-intro">
      <h2>{cup ? 'Кубок группы' : 'Вызов сопернику'}</h2>
      <p>{cup ? 'Четыре игрока, два полуфинала и финал.' : 'Два участника решают одинаковые задания.'}<br />
        Три раунда по 45 секунд. Одно очко за верный ответ.</p>
      <button className="arena-gold" disabled={busy} onClick={() => void send({ action: 'create', mode, requestId: newStudyRequestId() })}>
        {cup ? 'Создать турнир' : 'Создать дуэль'}
      </button>
    </div>
    {cup && <div className="arena-intro">
      <h2>Гроза и Солнце</h2>
      <p>Две команды, пять раундов по 45 секунд. Одно очко команде за каждый верный ответ.</p>
      <button className="arena-gold" disabled={busy} onClick={() => void send({ action: 'create', mode: 'teams', requestId: newStudyRequestId() })}>Создать матч 2 × 2</button>
    </div>}</div>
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
    {room.mode !== 'duel' && <div className="arena-roster">{(room.mode === 'teams' ? [0, 2, 1, 3] : [0, 1, 2, 3]).map(index => {
      const player = room.players[index];
      return <div key={index}>
        {room.mode === 'teams' && <b className={'arena-squad-' + index % 2}>{squads[index % 2]}</b>}
        <PlayerPortrait player={player} size={40} />
        <span title={player?.name}>{player?.name || 'Ожидание'}</span>
      </div>;
    })}</div>}
  </Panel>;
}

function Round({ task, room, pair, locked, waiting, send, openJournal }: {
  openJournal: () => void;
  pair: ArenaPair;
  task: ShiftTask; room: ArenaRoom; locked: boolean; waiting: boolean; send: Send;
}) {
  const [numeric, setNumeric] = useState('');
  const [choiceIndex, setChoiceIndex] = useState<number | null>(null);
  const answer = levelOneAnswer(task, { numeric, choiceIndex });
  const number = task.response.kind === 'numeric';
  const disabled = locked || waiting;
  const encoded = task.payload?.encoded;
  const choices = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    const pick = (event: KeyboardEvent) => {
      if (disabled || number || event.ctrlKey || event.altKey || event.metaKey || event.repeat || event.isComposing ||
        event.defaultPrevented || document.querySelector('dialog[open]') || !/^[1-9]$/.test(event.key)) return;
      const input = choices.current?.querySelectorAll('input')[Number(event.key) - 1];
      if (input) { event.preventDefault(); input.focus(); input.click(); }
    };
    window.addEventListener('keydown', pick);
    return () => window.removeEventListener('keydown', pick);
  }, [disabled, number]);
  return <Panel className="arena-round">
    <form aria-label="Ответ на задание" onSubmit={event => {
      event.preventDefault();
      if (!locked && !waiting && answer) void send({ action: 'answer', code: room.code, instanceId: task.instanceId, answer });
    }}>
      <StationSide openJournal={openJournal} pair={pair} room={room} side={0} />
      <StationSide openJournal={openJournal} pair={pair} room={room} side={1} />
      <div className="arena-signal">
        {room.mode === 'teams' ? <RelayChart round={pair.round} /> : <ArenaChart />}
        <div className="arena-readout">
          <PixelIcon name="kn01" size={32} alt="" />
          {encoded && <strong>{encoded}</strong>}
          <span>{task.payload?.group ? 'Группа ' + task.payload.group : 'КН-01'}</span>
        </div>
      </div>
      <h2 aria-live="polite">{task.question}</h2>
      <div className="arena-hand">
      {number ? <div className="arena-numeric">
          <label htmlFor="arena-answer">Ответ{task.response.unit && ', ' + task.response.unit}</label>
          <button type="button" aria-label="Сменить знак" disabled={disabled} onClick={() => {
            setNumeric(toggleLevelOneSign(numeric)); document.getElementById('arena-answer')?.focus();
          }}>±</button>
          <input autoFocus type="text" id="arena-answer" inputMode="decimal" autoComplete="off" value={numeric}
            disabled={disabled} maxLength={24} onChange={event => setNumeric(event.target.value)} />
        </div> : <fieldset className="arena-options" ref={choices} disabled={disabled} aria-label="Варианты ответа">
          {task.payload?.options?.map((option, i) => <label key={option.id}>
            <span className="arena-card-key" aria-hidden="true">{i + 1}</span>
            <PixelIcon name={(['dispatch', 'weather', 'radar', 'map'] as const)[i % 4]} size={40} alt="" />
            <input type="radio" name="arena-choice" onChange={() => setChoiceIndex(option.id)} checked={choiceIndex === option.id} />
            <span>{option.label}</span>
          </label>)}
        </fieldset>}
      {waiting ? <p className="arena-accepted" role="status">Ответ принят. Ждём остальных.</p> :
        <button className="arena-gold" disabled={!answer || locked}>Отправить ответ</button>}
      </div>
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
    closed && room.mode === 'teams' ? room.winner !== null ? 'Победила команда «' + squads[room.winner] + '»' :
      pair?.reason === 'draw' ? 'Ничья' : 'Матч без победителя' :
    closed && room.mode === 'cup' ? (shared ? 'Победу разделили финалисты' : room.winner === null ? 'Турнир без победителя'
      : 'Кубок получает ' + room.players[room.winner].name)
      : pair?.winner === room.me ? 'Вы победили' : pair?.reason === 'draw' ? 'Ничья' :
        pair?.winner != null ? 'Победа — ' + room.players[pair.winner].name : 'Матч завершён';
  return <Panel className="arena-results">
    <h2 role="status"><PixelIcon name={room.winner == null ? 'kn01' : 'trophy-gold'} size={64} alt="" /><span>{label}</span></h2>
    {room.mode === 'teams' && <p>Ваша команда — «{squads[room.me % 2]}»</p>}
    {!closed && room.status === 'active' && <p>{pair?.winner === room.me ? 'Финал начнётся автоматически после второго полуфинала.' : 'Турнир продолжается. Следите за счётом.'}</p>}
    {room.pairs.filter(match => match.seats.includes(room.me) && match.status === 'finished').map(match => {
      const own = match.seats.indexOf(room.me);
      return <div key={match.stage}>
        <p>{stage[match.stage]} · {match.score.join(' : ')} · {match.reason === 'timeout' && match.winner === null ? 'Все участники пропустили задания' : match.reason && reasons[match.reason]}
          {room.mode === 'cup' && match.round > 3 && ' · Время верных ответов ' + match.seconds.join(' / ') + ' с'}</p>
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
  const [dialog, setDialog] = useState<'exit' | 'waiting' | 'rules' | 'journal' | null>(null);
  const actual = room?.mode ?? mode;
  const cup = actual !== 'duel';
  const pair = room?.pairs.filter(item => item.seats.includes(room.me)).at(-1);
  // Eliminated players watch the actual finalists without receiving their answers.
  const onStage = room?.pairs.find(item => item.stage === 'final') ?? pair;
  const cue = useArenaPerformance(room, onStage, unavailable);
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
  return <main className="arena-screen" data-mode={actual} data-live={!!active} aria-labelledby="arena-title">
    <Stadium cup={cup} finished={Boolean(cue.finale)} />
    <div className="arena-lights" aria-hidden="true" />
    <header className="arena-header">
      <button disabled={!!busy} onClick={() => waiting ? setDialog('waiting') : playing ? setDialog('exit') : void leave(true)}>← На станцию</button>
      <h1 id="arena-title"><PixelIcon name={cup ? 'trophy-gold' : 'trophy-star'} size={64} alt="" />{title[actual]}</h1>
      <button onClick={() => setDialog('rules')}>Правила</button>
    </header>
    <div className="arena-body">
      {room !== undefined && <Dashboard pair={pair} room={room} user={user} cup={cup} now={now} />}
      <Contestants user={user} cup={cup} room={room} pair={onStage} cue={cue} />
      {(error || unavailable) && <div className="arena-alert" role="alert">
        {unavailable ? 'Связь прервана. Обновляем состояние игры…' : error}
        <button disabled={!!busy} onClick={() => void request()}>Обновить</button>
        {room && <button onClick={onBack}>Вернуться без выхода из игры</button>}
      </div>}
      {room === undefined ? !error && !unavailable && <Panel><p role="status">Подключаемся к залу…</p></Panel> :
        !room ? <Entry mode={mode} busy={!!busy || unavailable} send={request} /> :
        waiting ? <Waiting room={room} now={now} /> :
        active ? pair.task ? <Round openJournal={() => setDialog('journal')} pair={pair} key={pair.task.instanceId} task={pair.task} room={room} waiting={!!sent}
          locked={!!busy || unavailable || now >= (pair.deadline ?? 0)} send={request} />
          : <Panel><p role="status">{sent ? 'Ответ принят. Ждём соперника.' : 'Получаем задание…'}</p></Panel>
          : <Results room={room} pair={pair} />}
      {active && latest && <div className="arena-previous" data-correct={String(latest.correct[pair.seats.indexOf(room.me)])} role="status">Раунд {latest.round} · {
        latest.correct[pair.seats.indexOf(room.me)] === null ? 'Пропуск' : latest.correct[pair.seats.indexOf(room.me)] ? 'Верно' : 'Ошибка'
      } · Верный ответ — {latest.expected}</div>}
      {room?.mode === 'cup' && room.pairs.length > 0 && <Bracket room={room} />}
      {room && !playing && !waiting && <button className="arena-gold" disabled={!!busy} onClick={() => void leave(false)}>
        {room.status === 'active' ? 'Покинуть турнир' : 'Новая игра'}
      </button>}
    </div>
    {dialog && (dialog !== 'waiting' || waiting) && <Dialog close={close}>
      {dialog === 'journal' && pair && room ? <>
        <Journal pair={pair} room={room} />
        <button className="arena-gold" onClick={close}>К заданию</button>
      </> : dialog === 'rules' ? <>
        <h2 id="arena-dialog-title">{title[actual]}</h2>
        <p>Играют участники одной группы. Создайте комнату и передайте её код остальным. Как только все войдут, начнётся первый раунд.</p>
        {cup && <p>В игре 2 × 2 первый и третий участники играют за «Грозу», второй и четвёртый — за «Солнце». В каждом из пяти раундов у каждого игрока 45 секунд на один ответ. За верный ответ команда получает очко. При равном счёте — ничья. Если один вышел, напарник продолжает матч.</p>}
        <p>В личной игре у каждой пары три задания КН-01. На каждое — 45 секунд и одна попытка. Верный ответ приносит одно очко.</p>
        {cup ? <p>Победители двух полуфиналов выходят в финал. При ничьей даётся четвёртое задание. Затем сравнивается время верных ответов с порогом две секунды. Если равенство сохраняется, в полуфинале будет пятое задание, затем жребий. В финале победу делят.</p>
          : <p>При равном счёте — ничья.</p>}
        <p>При нулевом счёте в паре игрок, сделавший хотя бы одну попытку, обходит соперника без ответов. Если оба пропустили все задания, победителя нет. Игра не влияет на учебный рейтинг.</p>
        <button className="arena-gold" onClick={close}>Понятно</button>
      </> : <>
        <h2 id="arena-dialog-title">{dialog === 'waiting' ? 'Покинуть комнату?' : 'Сдаться и выйти?'}</h2>
        <p>{dialog === 'waiting' ? 'Ваше место освободится для другого участника.' : actual === 'teams' ? 'Вернуться в матч нельзя. Если напарник остался, он продолжит один.' : 'После выхода вернуться в матч нельзя.'}</p>
        <div className="arena-confirm">
          <button className="arena-gold" onClick={close}>Остаться</button>
          <button onClick={() => void leave(true, dialog === 'waiting')}>{dialog === 'waiting' ? 'Покинуть комнату' : 'Сдаться'}</button>
        </div>
      </>}
    </Dialog>}
  </main>;
}
