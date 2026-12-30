import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, type CourseStage, type CourseReview, type CourseSession, type ShiftTask, type SessionUser } from '../../api';
import { SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { levelOneNumber, newStudyRequestId } from '../levelOne/levelOneModel';
import { WorkroomBackdrop, taskWorkroom } from '../shift/WorkroomBackdrop';
import './course.css';

const emblems = ['post', 'thermometer', 'barometer', 'wind', 'lamp', 'certificate'];
const rooms = ['Срок и индекс станции', 'Температура и точка росы', 'Давление и тенденция', 'Направление, скорость, облачность', 'Сводка со станции 26063', 'Итоговая тренировка'];

function Badge({ stage }: { stage: CourseStage }) {
  return <img width="48" height="48" alt="" src={'/assets/course-r10/' + emblems[stage.number - 1] + '.png'} />;
}

function Explanation({ row }: { row: CourseReview }) {
  return <div className="course-explanation">
    <p>Ваш ответ <strong>{row.selected}</strong></p>
    {!row.correct && <p>Верный ответ <strong>{row.expected}</strong></p>}
    <p>{row.explanation}</p>
    {row.sources.map(s => <small key={s.sourceId + s.locator}>КН-01 · {s.locator ?? s.sourceId}</small>)}
  </div>;
}

function Question({ task, final, pending, onAnswer }: {
  task: ShiftTask; final: boolean; pending: boolean; onAnswer: (value: unknown) => void;
}) {
  const { steps = [], stations = [], options = [], observations = [], encoded, group } = task.payload ?? {};
  const { kind, unit } = task.response;
  const [text, setText] = useState('');
  const [order, setOrder] = useState(steps);
  const [pick, setPick] = useState<string | number | null>(null);
  const numeric = levelOneNumber(text);
  const valid = kind === 'numeric' ? numeric !== null
    : kind === 'sequence' ? order.length > 0 : pick !== null;

  function move(from: number, delta: number) {
    const next = [...order];
    next.splice(from + delta, 0, ...next.splice(from, 1));
    setOrder(next);
  }

  return <form className="course-question" data-instance={task.instanceId} onSubmit={e => {
    e.preventDefault();
    if (pending || !valid) return;
    onAnswer(kind === 'numeric' ? { value: numeric } : kind === 'sequence' ? { order: order.map(step => step.id) }
      : kind === 'choice' ? { choiceIndex: pick } : { stationId: pick });
  }}>
    {encoded && task.definitionId !== 'tmpl_c1_station_26063' && <div className="course-tape"><span>{group}</span><b>{encoded}</b></div>}
    <h2 id="course-question">{task.question.replace(/:$/, '')}</h2>
    <fieldset disabled={pending} aria-labelledby="course-question">
      {kind === 'numeric' && <label className="course-number">
        <input aria-label="Числовой ответ" inputMode="decimal" maxLength={18} autoComplete="off" value={text}
          placeholder="Число" onChange={e => setText(e.target.value)} />
        {unit && <span>{unit}</span>}
      </label>}
      {kind === 'numeric' && !valid && text && <span role="status">Введите одно число. Дробную часть отделите запятой или точкой.</span>}
      {kind === 'choice' && options.map(o => <label className="course-option" key={o.id}>
        <input type="radio" name="choice" checked={pick === o.id} onChange={() => setPick(o.id)} />
        {o.label}
      </label>)}
      {kind === 'findError' && stations.map(s => <label key={s.id} className="course-option">
        <input type="radio" name="station" checked={pick === s.id} onChange={() => setPick(s.id)} />
        <span>{s.name}</span>
        {observations.filter(o => o.stationId === s.id).map(o =>
          <strong key={o.field}>{o.field} {o.numericValue?.toLocaleString('ru-RU')} °C</strong>)}
      </label>)}
      {kind === 'sequence' && order.map((step, i) => <div key={step.id} className="course-order" data-step={step.id}>
        <span>{i + 1}. {step.label}</span>
        <button type="button" disabled={!i} aria-label={'Поднять ' + step.label} onClick={() => move(i, -1)}>↑</button>
        <button type="button" disabled={i === steps.length - 1} aria-label={'Опустить ' + step.label} onClick={() => move(i, 1)}>↓</button>
      </div>)}
    </fieldset>
    <button className="course-action" type="submit" disabled={!valid || pending}>{final ? 'Сдать ответ' : 'Проверить ответ'}</button>
  </form>;
}

export function LevelMap({ onExit, user, fromRewards = false }: { onExit: () => void; user: SessionUser; fromRewards?: boolean }) {
  const [stages, setStages] = useState<CourseStage[]>([]);
  const [run, setRun] = useState<CourseSession | null>(null);
  const [feedback, setFeedback] = useState(false);
  const [pending, setPending] = useState(false);
  const [fault, setFault] = useState('');
  const request = useRef<AbortController | null>(null);
  const panel = useRef<HTMLElement>(null);
  const stage = stages.find(s => s.id === run?.stageId);
  const done = stages.filter(s => s.done).length;
  const last = run?.review.at(-1);
  const score = run?.review.filter(r => r.correct).length ?? 0;
  const mode = !run ? 'map' : feedback ? 'feedback' : run.task ? 'question' : 'summary';

  async function transact(action: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return;
    const ctrl = request.current = new AbortController();
    setFault('');
    setPending(true);
    try { await action(ctrl.signal); }
    catch (error) {
      if (!ctrl.signal.aborted) setFault(error instanceof Error ? error.message : 'Не удалось загрузить курс.');
    } finally {
      if (request.current === ctrl) {
        setPending(false);
        request.current = null;
      }
    }
  }

  async function loadStage(item: CourseStage, review: boolean, signal: AbortSignal) {
    const next = review && item.lastId ? await api.courseRun(item.lastId, signal)
      : item.activeId ? await api.courseRun(item.activeId, signal)
      : await api.startCourse(item.id, newStudyRequestId(), signal);
    if (!signal.aborted) { setFeedback(false); setRun(next); }
  }

  function loadMap(requested?: string | null) {
    void transact(async signal => {
      const next = await api.course(signal);
      if (signal.aborted) return;
      setStages(next);
      setRun(null);
      setFeedback(false);
      // A deep link alone cannot start practice. Check the latest permissions,
      // then consume this in-app choice, so refresh never creates a second run.
      const choice = next.find(item => item.id === requested && !item.missing.length);
      if (choice && !history.state?.openedCourseStage) {
        history.replaceState({ ...history.state, openedCourseStage: choice.id }, '');
        await loadStage(choice, false, signal);
      }
    });
  }
  function showMap() { loadMap(); }
  useEffect(() => {
    loadMap(fromRewards ? new URLSearchParams(window.location.search).get('stage') : null);
    return () => { request.current?.abort(); request.current = null; };
  }, []);

  useLayoutEffect(() => {
    panel.current?.querySelector('h1')?.focus({ preventScroll: true });
    panel.current?.closest('.app-page-viewport')?.scrollTo(0, 0);
  }, [mode, run?.answered, stages]);

  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || pending) return;
      e.preventDefault();
      if (run) showMap();
      else onExit();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [run, pending, onExit]);

  function open(item: CourseStage, review = false) {
    void transact(signal => loadStage(item, review, signal));
  }

  function answer(value: unknown) {
    if (!run?.task || !stage) return;
    const id = run.task.instanceId;
    void transact(async signal => {
      const next = await api.courseAnswer(run.id, id, value, signal);
      if (!signal.aborted) { setRun(next); setFeedback(!stage.minimum); }
    });
  }

  return <main className="workroom-screen course-screen" data-course={mode}>
    <WorkroomBackdrop room={mode === 'map' ? 'reading' : taskWorkroom(run?.task?.response.kind)} interlude={mode !== 'question'} />
    <section className="course-panel" ref={panel} aria-busy={pending}>
      <header className="course-top">
        {stage ? <Badge stage={stage} /> : <SavedAvatarPortrait portrait={user.avatarPortrait} size={40} />}
        <div>
          <small>{stage && run ? (stage.minimum ? 'Итоговая тренировка' : 'Смена 0' + stage.number)
            + ' · ' + (mode === 'question' ? run.answered + 1 : run.answered) + ' из ' + run.total : 'Станция 26063  /  ' + user.displayName}</small>
          <h1 tabIndex={-1}>{stage?.title ?? 'Карта курса КН-01'}</h1>
        </div>
        <button type="button" disabled={pending && !!run} onClick={run ? showMap : onExit}>{run ? 'К карте' : fromRewards ? 'К наградам' : 'На станцию'}</button>
      </header>
      {fault && <div role="alert">{fault} <button onClick={showMap}>Обновить карту</button></div>}
      {!run && !!stages.length && <>
        <div className="course-intro">
          <span>{done === stages.length ? 'Курс пройден. Можно повторить любую смену.' : done ? 'Выберите открытую смену' : 'Начните со смены «Позывные эфира»'}</span>
          <span>Пройдено {done} из {stages.length}</span>
        </div>
        <div className="course-grid">
          {stages.map(s => {
            const locked = !!s.missing.length;
            const first = stages.find(x => x.id === s.missing[0])!;
            const status = locked ? (s.missing.length > 1 ? 'Откроется через ' + s.missing.length + (s.missing.length === 5 ? ' смен' : ' смены') : 'После «' + first.title + '»')
              : s.answered !== null ? 'Продолжить · ' + s.answered + ' из ' + s.total
              : s.done ? 'Повторить · рекорд ' + s.best + '/' + s.total
              : s.minimum ? 'Пройти · нужно ' + s.minimum + ' из ' + s.total : 'Начать · ' + s.total + (s.total === 4 ? ' задания' : ' заданий');
            return <article key={s.id} data-stage={s.id} data-done={s.done}>
              <button type="button" className="course-ticket" disabled={pending || locked} onClick={() => open(s)}>
                <Badge stage={s} />
                <span><small>{s.minimum ? 'Финал' : 'Смена 0' + s.number}</small><strong>{s.title}</strong></span>
                <span>{rooms[s.number - 1]}</span>
                <b>{status}</b>
              </button>
              {s.lastId && <button type="button" className="course-log" disabled={pending}
                onClick={() => open(s, true)} aria-label={'Разбор · ' + s.title}>Разбор</button>}
            </article>;
          })}
        </div>
        <p className="course-caption">После каждой смены откроется разбор. Принятые ответы сохраняются в профиле.</p>
      </>}
      {!run && !stages.length && pending && <p role="status">Открываем журнал…</p>}
      {run && stage && <div className="course-sheet">
        <div className="course-ruler" aria-hidden="true">
          {Array.from({ length: stage.total }, (_, i) => <i key={i} data-mark={i >= run.answered ? 'empty'
            : !run.review.length ? 'sealed' : run.review[i].correct ? 'right' : 'wrong'} />)}
        </div>
        {mode === 'question' && run.task && <>
          {!!stage.minimum && <p>Для зачёта нужно {stage.minimum} из {stage.total}. Ответы проверим в конце.</p>}
          <Question key={run.task.instanceId} task={run.task} final={!!stage.minimum} pending={pending} onAnswer={answer} />
        </>}
        {feedback && last && <>
          <h2>{last.correct ? 'Верно' : 'Разберём ошибку'}</h2>
          <p>{last.question}</p>
          <Explanation row={last} />
          <button type="button" className="course-action" onClick={() => setFeedback(false)}>{run.task ? 'Дальше' : 'К итогам'}</button>
        </>}
        {mode === 'summary' && <div className="course-summary">
          <h2>{!stage.minimum ? 'Смена завершена' : run.passed ? 'Курс пройден' : 'Попробуйте ещё раз'}</h2>
          <p>Верно {score} из {run.total}. {stage.minimum ? 'Порог тренировки — ' + stage.minimum + '. Без выдачи квалификации.' : 'Выберите строку для разбора.'}</p>
          <button type="button" disabled={pending} className="course-action" onClick={showMap}>Карта курса</button>
          {run.review.map((row, i) => <details key={i}>
            <summary><b>{i + 1}. {row.correct ? 'Верно' : 'Ошибка'}</b> · {row.question}</summary>
            <Explanation row={row} />
          </details>)}
        </div>}
      </div>}
    </section>
  </main>;
}
