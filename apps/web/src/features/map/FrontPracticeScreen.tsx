import { DeskGuide } from '../shift/DeskGuide';
import { useEffect, useRef, useState } from 'react';
import { ApiError, authenticatedRequest } from '../../api';
import { WorkroomBackdrop } from '../shift/WorkroomBackdrop';
import { PixelIcon } from '../ui/PixelIcon';
import { FrontKey, SynopticChart } from './SynopticChart';
import './fronts.css';

type Mode = 'name' | 'locate';
interface Review {
  mode: Mode;
  marker: number;
  choice: number;
  expected: number;
  correct: boolean;
  name: string;
  explanation: string;
}
interface Practice {
  order: number[];
  names: string[];
  history: Review[];
  task: { instanceId: string; mode: Mode; question: string; marker: number | null; answered: boolean } | null;
}

async function request(body?: object, signal?: AbortSignal) {
  const result = await authenticatedRequest<Practice | null>('/api/fronts', {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
  });
  if (result !== null && (!Array.isArray(result.order) || new Set(result.order).size !== 4 ||
      result.order.some(i => ![0,1,2,3].includes(i)) || result.order.length !== 4 ||
      result.names?.length !== 4 || !Array.isArray(result.history) || (!result.task && result.history.length !== 4))) {
    throw new Error('invalid_response');
  }
  return result;
}

export function FrontPracticeScreen({onBack}: {onBack: () => void}) {
  const [session, setSession] = useState<Practice | null>(null);
  const [legend, setLegend] = useState(false);
  const [ambiguous, setAmbiguous] = useState(false);
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(true);
  const [revision, setRevision] = useState(0);
  const pending = useRef(false);
  const advance = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const task = session?.task;
  const history = session?.history ?? [];
  const last = task?.answered ? history[history.length-1] : null;
  const done = session && !task;
  const step = done ? 4 : history.length + (last ? 0 : 1);
  const score = history.filter(h => h.correct).length;
  const streak = history.reduce((total,h) => h.correct ? total+1 : 0, 0);
  const interactive = !!task && !last && !waiting && !error;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      try {
        const data = await request(undefined,signal) ?? await request({action:'start'},signal);
        if (!signal.aborted) setSession(data);
      } catch {
        if (!signal.aborted) setError('Карта недоступна. Проверьте соединение.');
      } finally {
        if (!signal.aborted) setWaiting(false);
      }
    }
    void read();
    return () => controller.abort();
  }, [revision]);

  async function send(action: 'answer' | 'next' | 'start', choice?: number) {
    if (waiting || pending.current || error) return;
    setAmbiguous(false);
    pending.current = true;
    setWaiting(true);
    try {
      const data = await request({action, choice, instanceId:task?.instanceId});
      if (!data) throw new Error();
      setSession(data);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Подтверждение не получено. Сверьте ответ с сервером.');
    } finally {
      pending.current = false;
      setWaiting(false);
    }
  }

  useEffect(() => {
    if (waiting || error) return;
    if (last || done) advance.current?.focus({preventScroll:true});
    else if (step > 1) question.current?.focus({preventScroll:true});
  }, [last,done,step,waiting,error]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') onBack();
      if (interactive && /^[1-4]$/.test(e.key)) {
        e.preventDefault();
        void send('answer',Number(e.key)-1);
      }
    };
    window.addEventListener('keydown',key);
    return () => window.removeEventListener('keydown',key);
  });

  const cue = error || ambiguous ? 'consider' : waiting ? 'study'
    : done ? score === 4 ? 'finish' : 'explain'
    : legend ? 'explain' : last ? last.correct ? 'correct' : 'review'
    : task?.mode === 'locate' ? 'explain' : 'study';

  return <main className="workroom-screen front-room">
    <WorkroomBackdrop room="telegraph" interlude={!!done} />
    <DeskGuide cue={cue} />
    <header className="front-status">
      <button type="button" onClick={onBack}>‹ На станцию</button>
      <h1 tabIndex={-1}><DeskGuide compact cue={cue} /><span className="front-cartography"><PixelIcon name="cartography" size={40} alt="" /></span>Фронты на карте</h1>
      <span>Верно <strong>{score} / 4</strong></span>
    </header>
    {session && !done && <aside className="front-mentor">
      {legend && <div id="front-legend">{session.names.map((name, i) =>
        <div key={name}><FrontKey kind={i}/><span>{name}</span></div>)}</div>}
      <button type="button" aria-expanded={legend} aria-label="Условные знаки" onClick={() => setLegend(v => !v)}>
        <span>{legend ? 'Свернуть' : last ? last.correct ? 'Так держать!' : 'Сверим знаки?' :
          task?.mode === 'locate' ? 'Найди линию' : 'Смотри на форму знаков'}</span>
        <small>{legend ? 'Закрыть легенду' : 'Условные знаки  ›'}</small>
      </button>
    </aside>}
    <div className="front-stage">
      {session && !done && <aside className="front-log" aria-label="Ход тренировки">
        <strong>Лист заданий</strong>
        <ol>{[0,1,2,3].map(i => {
          const item = history[i];
          return <li key={i} aria-current={i===step-1 ? 'step' : undefined} data-mark={item ? item.correct ? 'yes' : 'no' : ''}>
            {item ? <FrontKey kind={session.order[item.marker]} /> : <PixelIcon name={i%2 ? 'cartography' : 'map'} size={32} alt="" />}
            <div><small>{i+1} · {item ? item.correct ? 'Верно' : 'Ошибка' : i===step-1 ? 'Сейчас' : 'Далее'}</small>
            <span>{item ? item.name : i%2 ? 'Найти линию' : 'Назвать фронт'}</span></div>
          </li>;
        })}</ol>
      </aside>}
      <div className="front-ribbon">
        <strong>{done ? 'Разбор' : 'Задание ' + step + ' / 4'}</strong>
        <div className="front-track" aria-hidden="true">{[0,1,2,3].map(i =>
          <i key={i} data-mark={history[i] ? history[i].correct ? 'yes':'no' : step===i+1?'now':''} />)}</div>
        <span>Серия <b>×{streak}</b></span>
      </div>
      <section className="front-instrument" aria-label="Чтение синоптических знаков">
        {session && !done && <div className="front-chart">
          <SynopticChart order={session.order} onAmbiguous={() => setAmbiguous(true)} active={task?.marker ?? undefined}
            onPick={interactive && task?.mode==='locate' ? i => void send('answer',i) : undefined}
            selected={last?.mode==='locate' ? last.choice : undefined} correct={last?.marker} />
          <span className="front-stamp">Учебная схема · гПа</span>
        </div>}
        {error ? <div className="front-alert" role="alert"><p>{error}</p>
          <button type="button" onClick={() => {setWaiting(true); setError(''); setRevision(revision+1);}}>Обновить карту</button></div>
        : done ? <section className="front-results">
          <h2>Вы распознали {score} из 4 фронтов</h2>
          {history.map(h => <article key={h.marker} data-correct={h.correct}>
            <FrontKey kind={session.order[h.marker]} />
            <div><strong>№ {h.marker+1} · {h.name}</strong><p>{h.explanation}</p>
              {!h.correct && <small>Ваш ответ — {h.mode==='name' ? session.names[h.choice] : 'линия № '+(h.choice+1)}</small>}</div>
            <b>{h.correct ? 'Верно' : 'Ошибка'}</b>
          </article>)}
          <button ref={advance} type="button" disabled={waiting} onClick={() => void send('start')}>Пройти ещё раз</button>
        </section>
        : task && session ? <>
          <h2 tabIndex={-1} ref={question} aria-live="polite">{task.question}</h2>
          <div className="front-answers">
            {session.names.map((name,i) => <button type="button" key={i}
              disabled={!interactive} onClick={() => void send('answer',i)}
              data-result={i===last?.expected ? 'right':i===last?.choice?'wrong':''}>
              <kbd>{i+1}</kbd>
              {task.mode==='name' ? <><FrontKey kind={i}/><span>{name}</span></> : <span>Линия № {i+1}</span>}
            </button>)}
          </div>
          {last ? <div className="front-feedback" data-correct={last.correct}>
            <div role="status"><strong>{last.correct ? 'Верно!' : 'Ошибка.'} № {last.marker+1} · {last.name}</strong><p>{last.explanation}</p></div>
            <button type="button" ref={advance} disabled={waiting} onClick={() => void send('next')}>
              {step===4 ? 'Итоги' : 'Дальше'} ›</button>
          </div> : <p className="front-hint" role="status">{ambiguous ? 'Здесь сходятся три фронта. Выберите номер линии' : task.mode==='name' ? 'Выберите ответ под картой' : 'Нажмите на линию или её номер'} · Клавиши 1–4</p>}
        </> : <p role="status" className="front-alert">Раскладываем карту…</p>}
      </section>
    </div>
  </main>;
}
