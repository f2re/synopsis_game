import { DeskGuide } from './DeskGuide';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError, type BlitzLobby, type BlitzSession, type SessionUser, type ShiftTask, type StationPlotPayload, type TaskStep } from '../../api';
import { GAME_MARK } from '../../brand';
import { isSavedAvatarPortrait, SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { PixelIcon, PixelProgressBar } from '../ui';
import { handleRadioGroupKeyDown } from '../ui/radioGroupKeys';
import { levelOneNumber, newStudyRequestId, toggleLevelOneSign } from '../levelOne/levelOneModel';
import { StationPlotTask } from './StationPlotTask';
import { WorkroomBackdrop, taskWorkroom } from './WorkroomBackdrop';
import './ShiftWorkspace.css';
import './BlitzWorkspace.css';

interface BlitzWorkspaceProps {
  user: SessionUser;
  onExit: () => void;
  onOpenFronts: () => void;
  onStartPractice: () => void;
}
type RoundNotice = { text: string; correct?: boolean };

/** A display estimate only: accepting answers and ending the round belong to the server. */
function remainingAt(clock: { remaining: number; receivedAt: number } | null): number {
  return clock ? Math.max(0, Math.ceil((clock.remaining - (performance.now() - clock.receivedAt)) / 1000)) : 0;
}

const secondForms = new Intl.PluralRules('ru');
function timeLabel(seconds: number): string {
  const form = secondForms.select(seconds);
  if (form === 'one') return `Осталась ${seconds} секунда`;
  return `Осталось ${seconds} ${form === 'few' ? 'секунды' : 'секунд'}`;
}

function requestError(reason: unknown, fallback: string) {
  return reason instanceof ApiError ? reason.message : fallback;
}

// The server only publishes the current question and accepted attempts.
// A replay, reload or a second tab can replace the entire round at any time.
function streakFor(review: BlitzSession['review']) {
  let current = 0, best = 0;
  for (const answer of review) {
    current = answer.correct ? current + 1 : 0;
    best = Math.max(current, best);
  }
  return { current, best };
}

function RoundLog({ round }: { round: BlitzSession }) {
  return <ol className="blitz-log" aria-label="Ход раунда">
    {Array.from({ length: round.progress.total }, (_, index) => {
      const answer = round.review[index];
      const here = round.progress.current === index + 1;
      const state = answer ? answer.correct ? 'right' : 'wrong' : here ? 'current' : 'pending';
      return <li key={index} data-state={state} aria-current={here ? 'step' : undefined}>
        <span>{index + 1}</span>
        <span>{answer ? answer.correct ? 'Верно' : 'Ошибка' : here ? 'Сейчас' : 'Далее'}</span>
        {here && <img src="/ui/icons/icon_mode_blitz_32.png" width={32} height={32} alt="" />}
      </li>;
    })}
  </ol>;
}

function checkRound(round: BlitzSession) {
  if (!round?.id || !round.equipment || !round.progress || !Array.isArray(round.review)
    || (round.status !== 'completed' && (round.status !== 'active' || !round.task
      || !Number.isFinite(Date.parse(round.deadlineAt)) || !Number.isFinite(Date.parse(round.serverNow))))) {
    throw new ApiError(502, 'Не удалось прочитать раунд. Обновите данные.');
  }
}

export function BlitzWorkspace({ user, onExit, onOpenFronts, onStartPractice }: BlitzWorkspaceProps) {
  const [lobby, setLobby] = useState<BlitzLobby | null>(null);
  const [session, setSession] = useState<BlitzSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<RoundNotice | null>(null);
  const [remaining, setRemaining] = useState(0);
  const screen = useRef<HTMLElement>(null);
  const exitDialog = useRef<HTMLDialogElement>(null);
  const current = useRef<BlitzSession | null>(null);
  const clock = useRef<{ remaining: number; receivedAt: number } | null>(null);
  const requestInFlight = useRef(false);
  const refreshInFlight = useRef(false);
  const lastRefresh = useRef(0);
  const startRequest = useRef<string | null>(null);
  const mounted = useRef(true);
  const identityEpoch = useRef(0);
  const loadSequence = useRef(0);
  const accountId = useRef(user.id);
  const sessionOwner = useRef(user.id);
  accountId.current = user.id;

  function isCurrent(epoch: number): boolean { return mounted.current && identityEpoch.current === epoch && accountId.current === user.id; }

  function acceptSession(next: BlitzSession, epoch: number) {
    if (!isCurrent(epoch)) return;
    checkRound(next);
    const previous = current.current;
    const sameRound = previous?.id === next.id;
    // A slow poll or answer retry must never move another tab's accepted progress backwards.
    if (sameRound && (previous.progress.answered > next.progress.answered || previous.status === 'completed' && next.status === 'active'
      || Date.parse(next.serverNow) < Date.parse(previous.serverNow))) return;
    if (next.status === 'completed' || previous?.task?.instanceId !== next.task?.instanceId) setNotice(null);
    current.current = next;
    if (!sameRound || Date.parse(next.serverNow) > Date.parse(previous.serverNow)) {
      const reported = Date.parse(next.deadlineAt) - Date.parse(next.serverNow);
      const estimated = sameRound && clock.current ? clock.current.remaining - (performance.now() - clock.current.receivedAt) : reported;
      clock.current = { remaining: Math.max(0, Math.min(reported, estimated)), receivedAt: performance.now() };
    }
    setSession(next);
    setRemaining(next.status === 'active' ? remainingAt(clock.current) : 0);
  }

  async function load(epoch = identityEpoch.current) {
    if (!isCurrent(epoch)) return;
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.blitzLobby(AbortSignal.timeout(8_000));
      if (!isCurrent(epoch) || sequence !== loadSequence.current) return;
      if (typeof result?.eligible !== 'boolean') throw new ApiError(502, 'Не удалось проверить доступ к блицу. Повторите загрузку.');
      if (result.session) {
        acceptSession(result.session, epoch);
        if (result.session.status === 'active') setNotice({ text: 'Раунд восстановлен. Отсчёт продолжался.' });
      }
      setLobby(result);
    } catch (reason) { if (isCurrent(epoch) && sequence === loadSequence.current) setError(requestError(reason, 'Не удалось открыть блиц. Проверьте подключение.')); }
    finally { if (isCurrent(epoch) && sequence === loadSequence.current) setLoading(false); }
  }

  useEffect(() => {
    const epoch = ++identityEpoch.current;
    sessionOwner.current = user.id;
    mounted.current = true;
    current.current = null; clock.current = null; startRequest.current = null;
    requestInFlight.current = false; refreshInFlight.current = false; lastRefresh.current = 0;
    setSession(null); setLobby(null); setRemaining(0); setNotice(null); setError(''); setBusy(false);
    void load(epoch);
    return () => {
      mounted.current = false;
      // StrictMode can mount the same effect again before an earlier request settles.
      if (identityEpoch.current === epoch) identityEpoch.current += 1;
    };
  }, [user.id]);

  async function refresh() {
    const epoch = identityEpoch.current;
    const previous = current.current;
    const id = previous?.id;
    if (!isCurrent(epoch) || !id || refreshInFlight.current || requestInFlight.current) return;
    refreshInFlight.current = true;
    lastRefresh.current = performance.now();
    try {
      const next = await api.blitzSession(id, AbortSignal.timeout(8_000));
      if (!isCurrent(epoch) || current.current !== previous || requestInFlight.current) return;
      if (next?.id !== id) throw new ApiError(502, 'Не удалось сверить раунд. Обновите данные.');
      acceptSession(next, epoch);
      setError('');
    } catch (reason) {
      if (isCurrent(epoch) && current.current === previous && previous.status === 'active' && !requestInFlight.current) {
        setError(requestError(reason, 'Нет связи. Проверьте подключение и обновите данные.'));
      }
    } finally { if (isCurrent(epoch)) refreshInFlight.current = false; }
  }

  useEffect(() => {
    if (!session || session.status !== 'active') return;
    const tick = window.setInterval(() => {
      const value = remainingAt(clock.current);
      setRemaining(value);
      if (performance.now() - lastRefresh.current >= (value === 0 ? 2_000 : 5_000)) void refresh();
    }, 250);
    const reconnect = () => { if (!document.hidden) void refresh(); };
    window.addEventListener('online', reconnect);
    document.addEventListener('visibilitychange', reconnect);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener('online', reconnect);
      document.removeEventListener('visibilitychange', reconnect);
    };
  }, [session?.id, session?.status]);

  async function start() {
    const epoch = identityEpoch.current;
    if (!isCurrent(epoch) || requestInFlight.current || !lobby?.eligible) return;
    requestInFlight.current = true;
    setBusy(true); setError(''); setNotice(null);
    // Reuse after a lost response. A successful start clears it for the next deliberate round.
    try {
      startRequest.current ??= newStudyRequestId();
      const next = await api.startBlitz(startRequest.current, AbortSignal.timeout(8_000));
      if (!isCurrent(epoch)) return;
      acceptSession(next, epoch);
      startRequest.current = null;
    } catch (reason) { if (isCurrent(epoch)) setError(requestError(reason, 'Не удалось подтвердить старт. Нажмите кнопку ещё раз, чтобы открыть тот же раунд.')); }
    finally { if (isCurrent(epoch)) { requestInFlight.current = false; setBusy(false); } }
  }

  async function submit(instanceId: string, answer: unknown) {
    const epoch = identityEpoch.current;
    const id = current.current?.id;
    if (!isCurrent(epoch) || !id || requestInFlight.current || current.current?.task?.instanceId !== instanceId) return;
    if (!remainingAt(clock.current)) { void refresh(); return; }
    requestInFlight.current = true;
    setBusy(true); setError('');
    try {
      const result = await api.submitBlitzAnswer(id, instanceId, answer, AbortSignal.timeout(8_000));
      if (!isCurrent(epoch) || current.current?.id !== id) return;
      if (result?.session?.id !== id) throw new ApiError(502, 'Не удалось сверить ответ. Обновите данные.');
      acceptSession(result.session, epoch);
      if (current.current === result.session) {
        if (!result.accepted) setNotice({ text: 'Время истекло. Последний ответ не учтён.' });
        else if (result.session.status === 'active') {
          // A retry can acknowledge an earlier submission from another tab.
          const previous = result.session.review.at(-1);
          if (previous) setNotice({
            correct: previous.correct,
            text: previous.correct ? 'Предыдущий ответ верный' : 'Ошибка в предыдущем ответе',
          });
        }
      }
    } catch (reason) {
      if (!isCurrent(epoch)) return;
      setError(requestError(reason, 'Нет подтверждения. Сверяем ответы с сервером.'));
      if (!(reason instanceof ApiError) || reason.status === 409 || reason.status >= 500) {
        requestInFlight.current = false;
        await refresh();
        if (isCurrent(epoch) && current.current?.task?.instanceId === instanceId) {
          setError('Ответ не подтверждён. Проверьте подключение и повторите отправку.');
        }
      }
    } finally { if (isCurrent(epoch)) { requestInFlight.current = false; setBusy(false); } }
  }

  // The route stays mounted between tasks. Reset only on a real transition,
  // never on the clock tick or a poll of the current question.
  useEffect(() => {
    if (loading || !screen.current) return;
    const page = screen.current.closest('.app-page-viewport');
    if (page) page.scrollTop = 0;
    const target = screen.current.querySelector<HTMLElement>('.blitz-card h1, .blitz-question h1');
    const input = screen.current.querySelector<HTMLInputElement>('.blitz-question input');
    (input ?? target)?.focus({ preventScroll: true });
  }, [loading, session?.id, session?.status, session?.task?.instanceId]);

  if (sessionOwner.current !== user.id) return <main className="shift-shell blitz-shell" role="status">Открываем блиц…</main>;

  const active = session?.status === 'active';
  const completed = session?.status === 'completed';
  const contentStatus = session?.contentStatus ?? lobby?.contentStatus;
  const draft = Boolean(contentStatus && contentStatus !== 'published');
  const portrait = session ? session.equipment.avatarPortrait : user.avatarPortrait;
  const total = session?.progress.total ?? lobby?.total ?? 6;

  const duration = session?.durationSeconds ?? lobby?.durationSeconds ?? 90;
  const time = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
  const streak = streakFor(session?.review ?? []);

  const cue = error ? 'consider' : busy || loading ? 'study'
    : completed ? session.progress.correct === total ? 'finish' : 'explain'
    : !active ? 'study' : remaining === 0 ? 'consider'
    : notice?.correct !== undefined ? notice.correct ? 'correct' : 'review'
    : remaining <= 15 ? 'hurry' : 'study';

  function exit() {
    if (active) exitDialog.current?.showModal();
    else onExit();
  }

  return <main ref={screen} className={`shift-shell blitz-shell blitz-console workroom-screen${active ? ' workroom-screen--active' : ''}`}
    onKeyDown={event => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.repeat && !exitDialog.current?.open) {
        event.preventDefault();
        exit();
      }
    }}>
    <WorkroomBackdrop interlude={Boolean(lobby && !loading && !active)} room={completed ? 'reading' : taskWorkroom(session?.task?.response.kind)} />
    <DeskGuide key={session?.task?.instanceId} cue={cue} />
    <header className={`shift-topbar blitz-topbar${active ? ' is-active' : ''}`}>
      {active
        ? <>
          <div className="blitz-signal">
            <img src="/ui/icons/icon_mode_blitz_64.png" width={64} height={64} alt="" />
            <strong>Блиц</strong>
          </div>
          <div className={`blitz-timer ${remaining <= 15 ? 'blitz-timer--ending' : ''}`} role="timer" aria-label={timeLabel(remaining)}>
            <DeskGuide key={session.task?.instanceId} compact cue={cue} /><span aria-hidden="true">{time}</span>
            <meter className="blitz-clock" aria-hidden="true" min={0} max={duration} value={remaining} />
          </div>
          <div className="blitz-progress">
            <PixelProgressBar value={session.progress.answered} max={total} variant="gold" size="sm" stepText={`Задание ${session.progress.current} из ${total}`} />
            <span>Верно {session.progress.correct}</span>
          </div>
          <div className="blitz-streak" aria-label={`Верных ответов подряд: ${streak.current}`} role="group">
            <PixelIcon name="trophy-star" size={32} alt="" />
            <span>Серия <b>{streak.current}</b></span>
          </div>
        </>
        : <div className="shift-heading">
          <DeskGuide compact cue={cue} />
          <img src="/ui/icons/icon_mode_blitz_32.png" width={32} height={32} alt="" />
          <div className="shift-heading__text"><span className="shift-kicker">{GAME_MARK} · КН-01</span><strong>Блиц-практика</strong></div>
        </div>}
      <button type="button" className="shift-exit" onClick={exit} title={active ? 'Отсчёт продолжится после выхода' : undefined}>На станцию</button>
    </header>

    <div className="blitz-layout">
      <section className="blitz-content">
        {loading ? <section className="blitz-card" role="status"><h1>Открываем блиц…</h1><p>Проверяем доступ и сохранённый раунд.</p></section>
          : !lobby ? <section className="blitz-card">
            <h1 tabIndex={-1}>Блиц недоступен</h1>
            <p role="alert">{error}</p>
            <button type="button" className="shift-primary" onClick={() => void load()}>Повторить загрузку</button>
          </section> : <>
          {error && <div className="shift-error" role="alert"><p>{error}</p>{active && <button type="button" className="secondary-button" onClick={() => void refresh()}>Обновить состояние</button>}</div>}
          {!session && <section className="blitz-card">
            <span className="blitz-kicker">{lobby.eligible ? 'Самостоятельная тренировка' : 'Доступ после смены'}</span>
            <h1 tabIndex={-1}>Шесть заданий за {duration} секунд</h1>
            {lobby.eligible ? <>
              <p>Расшифруйте группы КН-01, восстановите их порядок и нанесите данные на схему станции.</p>
              <dl className="blitz-rules">
                <div><dt>Одна попытка</dt><dd>Ответ сразу открывает следующее задание.</dd></div>
                <div><dt>Общий таймер</dt><dd>Отсчёт продолжится и после выхода.</dd></div>
                <div><dt>Разбор</dt><dd>Результат и объяснения появятся в конце.</dd></div>
              </dl>
              <button type="button" className="shift-primary" disabled={busy} onClick={() => void start()}>{busy ? 'Начинаем…' : `Начать блиц · ${duration} с`}</button>
            </> : <div className="blitz-locked">
              <p>Чтобы открыть блиц, завершите дежурную смену КН-01. В ней 10 заданий без таймера.</p>
              <p>Первый уровень учитывается отдельно.</p>
              <button type="button" className="shift-primary" onClick={onStartPractice}>К учебной смене</button>
            </div>}
            <button type="button" className="secondary-button" disabled={busy} onClick={onOpenFronts}>Фронты на карте · без таймера</button>
          </section>}

          {active && session.task && <>
            {remaining === 0 && <p className="blitz-sync" role="status">Время вышло. Проверяем результат…</p>}
            <BlitzQuestion key={session.task.instanceId} task={session.task} disabled={busy || remaining === 0}
              notice={notice} onSubmit={answer => void submit(session.task!.instanceId, answer)} />
          </>}

          {completed && <section className="blitz-card blitz-result" aria-labelledby="blitz-result-title">
            <span className="blitz-kicker">Итог раунда</span>
            <h1 id="blitz-result-title" tabIndex={-1}>{session.finishReason === 'timeout' ? 'Время вышло' : 'Раунд завершён'}</h1>
            <dl className="blitz-result__score">
              <div><dt>Верно</dt><dd>{session.progress.correct} из {total}</dd></div>
              <div><dt>С ошибкой</dt><dd>{session.progress.answered - session.progress.correct}</dd></div>
              <div><dt>Без ответа</dt><dd>{total - session.progress.answered}</dd></div>
            </dl>
            {session.finishReason === 'timeout' && notice && <p role="status">{notice.text}</p>}
            <div className="blitz-result__actions">
              <button type="button" className="shift-primary" disabled={busy} onClick={() => void start()}>{busy ? 'Начинаем…' : `Новый блиц · ${duration} с`}</button>
              <button type="button" className="secondary-button" onClick={onStartPractice}>Спокойная учебная смена</button>
            </div>
            <p className="blitz-fine">{streak.best > 1 && <strong>Лучшая серия — {streak.best} подряд. </strong>}Результат сохранён. Блиц не меняет рейтинг и допуск.</p>
            {session.review.length > 0 && <div className="blitz-review">
              <h2>Разбор ответов</h2>
              {session.review.map((item, index) => <details key={item.instanceId}>
                <summary><span>{index + 1}. {item.question}</span><b data-correct={item.correct}>{item.correct ? 'Верно' : 'Есть ошибка'}</b></summary>
                <p>{item.explanation}</p>
                {item.sources.map(source => <p className="blitz-review__source" key={`${source.sourceId}:${source.locator}`}>{source.title} · {source.locator}</p>)}
              </details>)}
            </div>}
          </section>}
        </>}
        {draft && <p className="shift-draft">Задания проходят методическую проверку.</p>}
      </section>

      <aside className="blitz-profile" aria-label="Персонаж в блице" data-correct={notice?.correct}>
        <div className="blitz-profile__portrait"><SavedAvatarPortrait portrait={portrait} size={80} label={session ? 'Портрет на начало раунда' : 'Сохранённый портрет'} missingLabel={session ? 'Портрет не сохранён для этого раунда' : 'Сохраните портрет в гардеробе'} /></div>
        <div className="blitz-profile__identity"><strong>{user.displayName}</strong></div>
        <details key={session?.id} className="blitz-profile__details">
          <summary>Комплект и время</summary>
          <p>{isSavedAvatarPortrait(portrait) ? session ? 'Портрет и комплект на начало раунда.' : 'Ваш сохранённый портрет.' : session ? 'Портрет не сохранён для этого раунда.' : 'Сохраните портрет в гардеробе.'} Экипировка не даёт подсказок и дополнительных попыток.</p>
          <p>Выход и перезагрузка не останавливают отсчёт. Вы можете вернуться к раунду до конца времени.</p>
        </details>
        {active && <RoundLog round={session} />}
      </aside>
    </div>
    {active && <dialog ref={exitDialog} className="blitz-confirm" aria-labelledby="blitz-exit-title" aria-describedby="blitz-exit-note">
      <h2 id="blitz-exit-title">Выйти из блица?</h2>
      <p id="blitz-exit-note">Отсчёт продолжится. До конца раунда можно вернуться к заданию.</p>
      <div className="blitz-result__actions">
        <button type="button" className="shift-primary" onClick={() => exitDialog.current?.close()}>Продолжить блиц</button>
        <button type="button" className="secondary-button" onClick={onExit}>Вернуться на станцию</button>
      </div>
    </dialog>}
  </main>;
}

function BlitzQuestion({ task, disabled, notice, onSubmit }: { task: ShiftTask; notice: RoundNotice | null; disabled: boolean; onSubmit: (answer: unknown) => void }) {
  const [numeric, setNumeric] = useState('');
  const [choiceIndex, setChoiceIndex] = useState<number | null>(null);
  const [steps, setSteps] = useState<TaskStep[]>(task.payload?.steps ?? []);
  const [placements, setPlacements] = useState<Record<string, string>>({});
  const input = useRef<HTMLInputElement>(null);
  const number = levelOneNumber(numeric);
  const kind = task.response.kind;
  const unit = task.response.unit;
  // Choice payloads contain only options. Magnify only an unambiguous
  // five-digit group already printed in the public question.
  const printed = kind === 'choice' ? task.question.match(/(?<=группа )\d{5}\b/giu) : null;
  const code = task.payload?.encoded ?? (printed?.length === 1 ? printed[0] : null);
  const [editingNumber, setEditingNumber] = useState(false);
  // A sign or a decimal separator can be the next keystroke in a valid
  // observation. These drafts are never submitted as a complete number.
  const partial = /^[+−-]?$|^[+−-]?\d*[.,]$/u.test(numeric.trim());
  const invalid = numeric.trim() !== '' && number === null && !(editingNumber && partial);
  const valid = kind === 'numeric' ? number !== null
    : kind === 'choice' ? choiceIndex !== null
      : kind === 'sequence' ? steps.length > 0
        : kind === 'stationPlot' ? (task.payload?.observations?.length ?? 0) > 0 && Object.keys(placements).length === task.payload?.observations?.length : false;

  function submit() {
    if (disabled || !valid) return;
    onSubmit(kind === 'numeric' ? { value: number } : kind === 'choice' ? { choiceIndex } : kind === 'sequence' ? { order: steps.map((step) => step.id) } : { placements });
  }

  // Keep the moved group in the keyboard path even when an arrow becomes
  // disabled on the first or last row. A timer tick must not reclaim focus.
  const moving = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const button = moving.current;
    moving.current = null;
    const row = button?.closest('.shift-sequence-row');
    if (!button || !row?.isConnected) return;
    const target = button.disabled ? row.querySelector<HTMLButtonElement>('button:enabled') : button;
    target?.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }, [steps]);

  function move(index: number, direction: -1 | 1, button: HTMLButtonElement) {
    if (disabled || !steps[index + direction]) return;
    moving.current = button;
    const next = [...steps];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setSteps(next);
  }

  return <article className="shift-card blitz-question" data-kind={kind}>
    {notice && <p className="blitz-notice" data-correct={notice.correct} role="status">{notice.text}</p>}
    <h1 id="blitz-question" tabIndex={-1}>{task.question}</h1>
    {code && <div className="kn01-code" data-magnified={!task.payload?.encoded || undefined}
      aria-hidden={!task.payload?.encoded || undefined} aria-label={`Кодовая группа ${code}`}>
      {unit === 'degC' && <img src="/assets/course-r10/thermometer.png" width={48} height={48} alt="" />}
      {unit === 'hPa' && <img src="/assets/course-r10/barometer.png" width={48} height={48} alt="" />}
      {kind === 'choice' && <img src="/assets/course-r10/post.png" width={48} height={48} alt="" />}
      <span>{code}</span>
    </div>}
    {task.payload?.group && <div className="kn01-group">Группа <code>{task.payload.group}</code></div>}
    {kind === 'numeric' && <div className="blitz-number">
      <label htmlFor="blitz-number">Числовой ответ</label>
      <div>
        {unit === 'degC' && <button type="button" className="blitz-sign" aria-label="Изменить знак числа" disabled={disabled} onClick={() => {
          setNumeric(toggleLevelOneSign);
          input.current?.focus({ preventScroll: true });
        }}>±</button>}
        <input ref={input} id="blitz-number" disabled={disabled} inputMode="decimal" enterKeyHint="send" maxLength={80}
          value={numeric} aria-invalid={invalid} aria-describedby={invalid ? 'blitz-number-help' : 'blitz-question'}
          onFocus={() => setEditingNumber(true)} onBlur={() => setEditingNumber(false)}
          onChange={event => setNumeric(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.repeat && !event.nativeEvent.isComposing) submit(); }} />
        {unit && <b>{unit === 'degC' ? '°C' : unit === 'hPa' ? 'гПа' : unit}</b>}
      </div>
      <p id="blitz-number-help" aria-hidden={!invalid}>Введите число без единиц. Подойдут запятая и точка.</p>
    </div>}
    {kind === 'choice' && <div className="shift-options" role="radiogroup" aria-label="Варианты ответа" onKeyDown={handleRadioGroupKeyDown}>{(task.payload?.options ?? []).map((option, index) => <button key={option.id} disabled={disabled} type="button" role="radio" tabIndex={!disabled && (choiceIndex ?? task.payload?.options?.[0]?.id) === option.id ? 0 : -1} aria-checked={choiceIndex === option.id} className={choiceIndex === option.id ? 'is-selected' : ''} onClick={() => setChoiceIndex(option.id)}><span>{index + 1}</span>{option.label}</button>)}</div>}
    {kind === 'sequence' && <div className="shift-sequence" aria-label="Порядок групп">
      {steps.map((step, index) => <div className="shift-sequence-row" key={step.id}>
        <b>{index + 1}</b><code>{step.label}</code>
        <div>{([-1, 1] as const).map(direction =>
          <button key={direction} type="button"
            aria-label={`${direction < 0 ? 'Поднять' : 'Опустить'} ${step.label}, строка ${index + 1} из ${steps.length}`}
            disabled={disabled || !steps[index + direction]}
            onClick={event => move(index, direction, event.currentTarget)}
            onKeyDown={event => {
              if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
              event.preventDefault();
              move(index, event.key === 'ArrowUp' ? -1 : 1, event.currentTarget);
            }}>{direction < 0 ? '↑' : '↓'}</button>)}
        </div>
      </div>)}
    </div>}
    {kind === 'stationPlot' && task.payload?.observations && task.payload?.slots && <StationPlotTask payload={task.payload as StationPlotPayload} placements={placements} onChange={setPlacements} disabled={disabled} />}
    <button type="button" className="shift-primary" disabled={disabled || !valid} onClick={submit}>{disabled ? 'Ожидаем сервер…' : 'Отправить ответ'}</button>
  </article>;
}
