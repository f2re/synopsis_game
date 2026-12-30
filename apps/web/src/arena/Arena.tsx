import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../api';
import { PixelScrollArea } from '../features/ui/PixelScrollArea';
import './arena.css';

type Mode = 'duel' | 'tournament';
type Observation = { id: string; name: string; t: number; td: number; p: number };
type Result = { pick: string | null; correctId: string; explanation: string; points: number; rival: number };
type Snapshot = {
  stage: 'duel' | 'semi' | 'final'; revision: string; score: number; rival: number;
  round: number; remaining: number; question: string; stations: Observation[];
  history: Result[]; qualifier?: [number, number]; result?: Result; finished: boolean;
};
const numberText = (value: number) => value.toFixed(1).replace('.', ',');

function Score({ title, score, rival, history }: { title: string; score: number; rival?: boolean; history: Result[] }) {
  return <div className={'ap-team' + (rival ? ' ap-bot' : '')}>
    <span className="ap-avatar" aria-hidden="true" />
    <div>{title}<div className="ap-track" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => <i key={i} className={history[i] ? history[i][rival ? 'rival' : 'points'] ? 'hit' : 'miss' : ''} />)}
    </div></div><strong>{score}</strong>
  </div>;
}

export function Arena({ mode, onExit }: { mode: Mode; onExit: () => void }) {
  return <Practice key={mode} mode={mode} onExit={onExit} />;
}

function Practice({ mode, onExit }: { mode: Mode; onExit: () => void }) {
  const cup = mode === 'tournament';
  const [game, setGame] = useState<Snapshot | null>(null);
  const [seconds, setSeconds] = useState(25);
  const [pick, setPick] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(true);
  const controller = useRef<AbortController | null>(null);
  const deadline = useRef(0);
  const primary = useRef<HTMLButtonElement>(null);
  const board = useRef<HTMLDivElement>(null);

  const sync = useCallback(async (action?: Record<string, string>) => {
    controller.current?.abort();
    const task = new AbortController();
    controller.current = task;
    setBusy(true);
    setError(false);
    const timeout = window.setTimeout(() => task.abort(), 10000);
    try {
      const view = await request<Snapshot | null>('/api/arena-practice/' + mode, {
        signal: task.signal, method: action ? 'POST' : 'GET', body: JSON.stringify(action),
      }, true);
      if (controller.current !== task) return;
      if (view !== null && !view?.stations?.length) throw new Error('arena');
      deadline.current = Date.now() + (view?.remaining ?? 0);
      setSeconds(Math.ceil((view?.remaining ?? 25000) / 1000));
      setGame(view);
      setPick('');
    } catch {
      if (controller.current === task) setError(true);
    } finally {
      window.clearTimeout(timeout);
      if (controller.current === task) setBusy(false);
    }
  }, [mode]);

  useEffect(() => {
    void sync();
    return () => { controller.current?.abort(); controller.current = null; };
  }, [sync]);

  useEffect(() => {
    if (!game || game.result || busy || error) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setSeconds(left);
      if (!left) {
        window.clearInterval(timer);
        void sync();
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [game, busy, error, sync]);

  useEffect(() => {
    if (busy) return;
    if (error || !game || game.result) primary.current?.focus({ preventScroll: true });
    else board.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [game, busy, error]);

  const result = game?.result;
  const final = game?.stage === 'final';
  const qualified = game?.round === 5 && !!result && !game.finished;
  const title = cup ? 'Турнирный зал' : 'Синоптическая дуэль';
  const outcome = game?.finished
    ? game.score === game.rival ? 'Ничья' : game.score > game.rival ? cup ? 'Кубок ваш!' : 'Победа!' : 'Победа соперника'
    : qualified ? 'Вы в финале!' : '';
  const label = error ? 'Повторить' : !game ? cup ? 'Начать турнир' : 'Начать дуэль'
    : game.finished ? 'Сыграть снова' : qualified ? 'В финал' : result ? 'Следующий раунд' : 'Завершить ход';
  const act = () => {
    if (error) return void sync();
    const revision = game?.revision ?? '';
    if (!game || game.finished) void sync({ type: 'start', revision });
    else if (result) void sync({ type: 'next', revision });
    else if (pick) void sync({ type: 'pick', revision, id: pick });
  };
  return <PixelScrollArea className="ap-scroll" label={title}>
    <main className={'ap-stage ap-' + mode} aria-label={title}>
      <div className="ap-score">
        <Score title={cup ? 'Гроза · вы' : 'Вы'} score={game?.score ?? 0} history={game?.history ?? []} />
        <div className="ap-clock">
          <span>{cup ? final ? 'Финал' : 'Полуфинал' : 'Раунд'} {game?.round ?? 1}/5</span>
          <strong className={seconds < 6 && !result ? 'ap-hurry' : ''}>{result ? 'Итог' : '00:' + String(seconds).padStart(2, '0')}</strong>
        </div>
        <Score title={(cup ? final ? 'Солнце' : 'Ветер' : 'Мария') + ' · бот'} score={game?.rival ?? 0} history={game?.history ?? []} rival />
      </div>
      {!cup && <div className="ap-match-note">{game ? <>Счёт<br />{game.score} : {game.rival}</> : 'Тренировка'}</div>}
      <section className="ap-play">
        <div className="ap-question" aria-live="polite">
          {error ? 'Не удалось обновить игру. Проверьте связь и повторите запрос.' : game?.question ?? title}
        </div>
        {game ? <div className="ap-board" ref={board}>
          {game.stations.map(o => <button key={o.id} type="button" aria-pressed={(result?.pick ?? pick) === o.id}
            disabled={busy || !!result || error} onClick={() => setPick(o.id)}
            className={result?.correctId === o.id ? 'ap-correct' : result?.pick === o.id ? 'ap-wrong' : ''}>
            <b>{o.name}</b>
            <span>T {numberText(o.t)}° · Td {numberText(o.td)}°</span>
            <span>{numberText(o.p)} гПа</span>
          </button>)}
        </div> : <div className="ap-brief">
          <img src={cup ? '/ui/icons/icon_trophy_gold_64.png' : '/ui/icons/icon_synoptic_chart_tile_64.png'} alt="" />
          <div><strong>{cup ? 'Полуфинал и финал' : 'Пять раундов по 25 секунд'}</strong>
          <p>{cup ? 'Обыграйте «Ветер» за пять раундов, чтобы встретиться с «Солнцем» в финале.' : 'Сравните шесть сводок, выберите станцию и завершите ход.'}</p>
          <p>За верный ответ получите 100 очков и по очку за каждую оставшуюся секунду.</p></div>
        </div>}
        <div className="ap-actions">
          <button type="button" onClick={onExit}>На станцию</button>
          <div role="status">
            {result ? <><b>{outcome || (result.points ? 'Верно!' : result.pick ? 'Ошибка' : 'Время вышло')}</b> · {result.explanation}
              <br />Вы +{result.points} · Бот +{result.rival}</> : game ? <>T — воздух · Td — точка росы, °C<br />{game.qualifier ? 'Полуфинал ' + game.qualifier.join(' : ') : 'Учебные сводки КН-01'}</> : 'Тренировка с ботом без рейтинга'}
          </div>
          <button type="button" ref={primary} className="ap-main" disabled={busy || (!error && !!game && !result && !pick)} onClick={act}>
            {busy ? 'Обновление…' : label}
          </button>
        </div>
      </section>
    </main>
  </PixelScrollArea>;
}
