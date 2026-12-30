import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type LevelOneLobby, type LevelOneReview, type LevelOneSession, type SessionUser, type ShiftTask } from '../../api';
import { GAME_MARK } from '../../brand';
import { worldAudio } from '@synopsis/world-engine/audio';
import { SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { PixelIcon } from '../ui';
import { handleRadioGroupKeyDown } from '../ui/radioGroupKeys';
import { WorkroomBackdrop } from '../shift/WorkroomBackdrop';
import { RewardGrants } from '../rewards/RewardGrants';
import { SHIFT_HANDOVER_NOTE } from '../shift/shiftLore';
import { clearLevelOneDraft, clearLevelOneStartKey, levelOneAnswer, levelOneCorrectAnswer, levelOneStartKey, newStudyRequestId, readLevelOneDraft, reviewedLevelOneAnswer, saveLevelOneDraft, toggleLevelOneSign, type LevelOneDraft } from './levelOneModel';
import '../shift/ShiftWorkspace.css';
import './levelOne.css';

interface Props {
  user: SessionUser;
  onExit: () => void;
  onOpenCharacter: () => void;
  onStartPractice: () => void;
  onOpenRewards?: () => void;
  onOpenCourse?: () => void;
}
interface CheckedTask { task: ShiftTask; review: LevelOneReview }
type PendingAnswer = { sessionId: string; task: ShiftTask; answer: { value: number } | { choiceIndex: number } };

function localDraftStore(): Storage | null {
  try { return window.sessionStorage; } catch { return null; }
}
function playDeskSound(id: string, volume = 1): void {
  try { worldAudio.play(id, { volume }); } catch { /* All feedback remains visible when sound is unavailable. */ }
}
function Sources({ sources }: { sources: LevelOneReview['sources'] }) {
  return <details className="level-one-sources"><summary>Источник и правило</summary>{sources.map(source => <div className="shift-source" key={`${source.sourceId}:${source.locator}`}><strong>{source.title}</strong><span>{source.locator}</span></div>)}</details>;
}

export function LevelOneScreen({ user, onExit, onOpenCharacter, onStartPractice, onOpenRewards, onOpenCourse }: Props) {
  const [lobby, setLobby] = useState<LevelOneLobby | null>(null);
  const [session, setSession] = useState<LevelOneSession | null>(null);
  const [draft, setDraft] = useState<LevelOneDraft>({ numeric: '', choiceIndex: null });
  const [checked, setChecked] = useState<CheckedTask | null>(null);
  const [busy, setBusy] = useState<'loading' | 'starting' | 'answer' | 'reference' | 'recover' | null>('loading');
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [notice, setNotice] = useState('');
  const mounted = useRef(true);
  const request = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const operationSequence = useRef(0);
  const pendingAnswer = useRef<PendingAnswer | null>(null);
  const startKey = useRef<string | null>(null);
  const sounded = useRef(new Set<string>());
  const heading = useRef<HTMLHeadingElement>(null);
  const feedbackHeading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);

  function isCurrent(operation: number) { return mounted.current && operationSequence.current === operation; }

  function adoptSession(next: LevelOneSession | null) {
    setSession(next);
    setChecked(null);
    setDraft(next?.task ? readLevelOneDraft(localDraftStore(), user.id, next.id, next.task) : { numeric: '', choiceIndex: null });
    setUncertain(false);
    pendingAnswer.current = null;
  }

  async function withRequest<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const abort = new AbortController();
    request.current = abort;
    const timer = window.setTimeout(() => abort.abort(), 8_000);
    try { return await operation(abort.signal); }
    catch (reason) {
      if (abort.signal.aborted) throw new Error('Сервер не ответил вовремя. Проверьте соединение и повторите запрос.');
      throw reason;
    } finally {
      window.clearTimeout(timer);
      if (request.current === abort) request.current = null;
    }
  }

  async function loadLobby() {
    if (inFlight.current) return;
    const operation = ++operationSequence.current;
    inFlight.current = true;
    setBusy('loading'); setError('');
    try {
      const next = await withRequest(api.levelOneLobby);
      if (!isCurrent(operation)) return;
      setLobby(next); adoptSession(next.session);
      if (next.session) {
        clearLevelOneStartKey(localDraftStore(), user.id); startKey.current = null;
        setNotice(next.session.status === 'active' ? 'Продолжаем с сохранённого задания.' : 'Открыт сохранённый результат.');
      }
    } catch (reason) { if (isCurrent(operation)) setError(reason instanceof Error ? reason.message : 'Не удалось открыть первый уровень.'); }
    finally { if (isCurrent(operation)) { setBusy(null); inFlight.current = false; } }
  }

  useEffect(() => {
    mounted.current = true;
    void loadLobby();
    return () => { mounted.current = false; operationSequence.current++; request.current?.abort(); inFlight.current = false; };
  }, []);

  useEffect(() => {
    if (session?.task && !checked) saveLevelOneDraft(localDraftStore(), user.id, session.id, session.task, draft);
  }, [user.id, session?.id, session?.task?.instanceId, draft.numeric, draft.choiceIndex, checked]);

  const complete = session?.status === 'completed' && !checked;
  const task = checked?.task ?? session?.task ?? null;
  const screen = useRef<HTMLElement>(null);
  const referenceHeading = useRef<HTMLHeadingElement>(null);
  const revealReference = useRef(false);
  const errorPanel = useRef<HTMLDivElement>(null);
  // The journal and source notes can move the whole page. Reset that scroll
  // only for a new task, review or result, never while editing an answer.
  useLayoutEffect(() => {
    const target = checked ? feedbackHeading : heading;
    target.current?.focus({ preventScroll: true });
    screen.current?.scrollIntoView({ block: 'start' });
    target.current?.scrollIntoView({ block: 'nearest' });
  }, [task?.instanceId, checked?.review.instanceId, complete, Boolean(lobby)]);
  useLayoutEffect(() => {
    if (revealReference.current && session?.reference) {
      revealReference.current = false;
      referenceHeading.current?.focus({ preventScroll: true });
      referenceHeading.current?.closest('aside')?.scrollIntoView({ block: 'nearest' });
    }
  }, [session?.reference]);
  useLayoutEffect(() => {
    if (error) errorPanel.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  async function start() {
    if (inFlight.current) return;
    const operation = ++operationSequence.current;
    inFlight.current = true; setBusy('starting'); setError('');
    try {
      startKey.current ??= levelOneStartKey(localDraftStore(), user.id, newStudyRequestId);
      const next = await withRequest(signal => api.startLevelOne(startKey.current!, signal));
      if (!isCurrent(operation)) return;
      adoptSession(next); setNotice('');
      clearLevelOneStartKey(localDraftStore(), user.id); startKey.current = null;
      playDeskSound('audio.equip.paper-turn');
    } catch (reason) { if (isCurrent(operation)) setError(reason instanceof Error ? reason.message : 'Не удалось получить бланк. Повторите запрос.'); }
    finally { if (isCurrent(operation)) { setBusy(null); inFlight.current = false; } }
  }

  function acceptChecked(next: LevelOneSession, answeredTask: ShiftTask) {
    const review = reviewedLevelOneAnswer(next.review, answeredTask.instanceId);
    if (!review) throw new Error('Сервер не вернул разбор принятого ответа. Проверьте сохранение.');
    setSession(next); setChecked({ task: answeredTask, review });
    setUncertain(false); pendingAnswer.current = null;
    clearLevelOneDraft(localDraftStore(), user.id, next.id, answeredTask.instanceId);
    setNotice('');
    if (!sounded.current.has(review.instanceId)) {
      sounded.current.add(review.instanceId);
      playDeskSound(review.correct ? 'audio.feedback.synoptic-chime' : 'audio.feedback.mistake-thud', review.correct ? 0.35 : 0.5);
    }
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (inFlight.current || !session || !task || checked) return;
    const answer = levelOneAnswer(task, draft);
    if (!answer && !pendingAnswer.current) return;
    const operation = ++operationSequence.current;
    const pending = pendingAnswer.current ?? { sessionId: session.id, task, answer: answer! };
    pendingAnswer.current = pending;
    inFlight.current = true; setBusy('answer'); setError('');
    try {
      const result = await withRequest(signal => api.submitLevelOneAnswer(pending.sessionId, pending.task.instanceId, pending.answer, signal));
      if (isCurrent(operation)) acceptChecked(result.session, pending.task);
    } catch (reason) {
      if (isCurrent(operation)) {
        // On a lost response retain the exact submitted answer until the server state is read.
        const definitiveRejection = reason instanceof ApiError && reason.status >= 400 && reason.status < 500 && reason.status !== 409;
        setUncertain(!definitiveRejection);
        if (definitiveRejection) pendingAnswer.current = null;
        setError(reason instanceof Error ? reason.message : 'Не удалось получить результат проверки.');
      }
    } finally { if (isCurrent(operation)) { setBusy(null); inFlight.current = false; } }
  }

  async function recover() {
    if (inFlight.current || !session) return;
    const operation = ++operationSequence.current;
    inFlight.current = true; setBusy('recover'); setError('');
    try {
      const next = await withRequest(signal => api.levelOneSession(session.id, signal));
      if (!isCurrent(operation)) return;
      const pending = pendingAnswer.current;
      if (pending && reviewedLevelOneAnswer(next.review, pending.task.instanceId)) acceptChecked(next, pending.task);
      else {
        const sameTask = next.task?.instanceId === task?.instanceId;
        setSession(next);
        if (!sameTask) adoptSession(next);
        setUncertain(false); pendingAnswer.current = null;
        setNotice('Сохранённое состояние проверено. Можно продолжать.');
      }
    } catch (reason) { if (isCurrent(operation)) setError(reason instanceof Error ? reason.message : 'Не удалось проверить сохранение.'); }
    finally { if (isCurrent(operation)) { setBusy(null); inFlight.current = false; } }
  }

  async function openReference() {
    if (inFlight.current || !session || !task || checked || uncertain || session.reference) return;
    const operation = ++operationSequence.current;
    inFlight.current = true; setBusy('reference'); setError('');
    try {
      const reference = await withRequest(signal => api.levelOneReference(session.id, task.instanceId, signal));
      if (!isCurrent(operation)) return;
      revealReference.current = true;
      setSession(current => current?.id === session.id ? {
        ...current, reference, equipment: reference.equipment, assistedTasks: reference.equipment.assistedTasks,
      } : current);
    } catch (reason) { if (isCurrent(operation)) setError(reason instanceof Error ? reason.message : 'Не удалось открыть объяснение.'); }
    finally { if (isCurrent(operation)) { setBusy(null); inFlight.current = false; } }
  }

  function advance() {
    if (!session || !checked) return;
    setChecked(null); setError(''); setNotice('');
    setDraft(session.task ? readLevelOneDraft(localDraftStore(), user.id, session.id, session.task) : { numeric: '', choiceIndex: null });
    playDeskSound('audio.equip.paper-turn');
  }

  const progress = session?.progress;
  const answerReady = Boolean(task && levelOneAnswer(task, draft));
  const blocked = Boolean(busy || checked || uncertain);
  const needsReview = session?.review.some(item => !item.correct);
  const portrait = session ? session.equipment.avatarPortrait : user.avatarPortrait;
  const numericUnit = task?.response.unit === 'degC' ? '°C' : task?.response.unit;

  const invalidNumber = task?.response.kind === 'numeric' && Boolean(draft.numeric.trim()) && !answerReady;
  // The choice id is local to this exact shuffled task. Never display that id
  // as the student's answer or try to map it using the next task's options.
  const checkedAnswer = checked?.task.response.kind === 'choice'
    ? checked.task.payload?.options?.find(option => option.id === checked.review.answer)?.label
    : checked ? levelOneCorrectAnswer(checked.review.answer) : null;

  function returnToAnswer() {
    const control = input.current ?? screen.current?.querySelector<HTMLButtonElement>('[role="radio"][tabindex="0"]');
    control?.focus({ preventScroll: true });
    control?.scrollIntoView({ block: 'center' });
  }

  return <main ref={screen} className="workroom-screen level-one-shell" data-level-state={busy === 'loading' ? 'loading' : complete ? 'completed' : task ? checked ? 'feedback' : 'task' : 'ready'}>
    <WorkroomBackdrop room="telegraph" interlude={Boolean(lobby && (!session || complete))} />
    <header className="level-one-topbar">
      <div className="level-one-observer">
        <SavedAvatarPortrait portrait={portrait} size={40} label={session ? 'Портрет на начало прохождения' : 'Сохранённый персонаж'} />
        <div><span className="shift-kicker"><span>{GAME_MARK} · </span>Кодовый пост</span><strong title={user.displayName}>{user.displayName}</strong></div>
      </div>
      <button type="button" className="shift-exit" onClick={onExit} disabled={Boolean(busy && busy !== 'loading')}>На станцию</button>
    </header>
    <div className="level-one-desk">
      {busy === 'loading' && !lobby ? <section className="level-one-card" aria-busy="true"><h1 ref={heading} tabIndex={-1}>Открываем первый уровень…</h1><p>Проверяем сохранённое прохождение.</p></section>
        : !lobby ? <section className="level-one-card"><h1 ref={heading} tabIndex={-1}>Не удалось открыть уровень</h1><p role="alert">{error}</p><button type="button" className="shift-primary" onClick={() => void loadLobby()} disabled={Boolean(busy)}>Повторить подключение</button></section>
        : <>
          {notice && <p className="level-one-notice" role="status">{notice}</p>}
          {error && <div ref={errorPanel} className="shift-error" role="alert"><p>{error}</p>{uncertain && <><p>Проверим, успел ли сервер сохранить ответ. Введённое значение оставлено на месте.</p><div className="level-one-actions"><button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void recover()}>Проверить сохранение</button><button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void submit()}>Отправить тот же ответ</button></div></>}</div>}
          {!session && <section className="level-one-card level-one-welcome">
            <div className="level-one-banner">
              <PixelIcon name="weather" size={64} alt="" />
              <div><span className="level-one-eyebrow">Уровень 1 · КН-01</span><h1 ref={heading} tabIndex={-1}>{lobby.title}</h1></div>
            </div>
            <ul className="level-one-rules">
              <li><PixelIcon name="telegram" size={32} alt="" /><span><strong>{lobby.total} заданий без таймера</strong>Сначала выберите ответы, затем введите числа.</span></li>
              <li><PixelIcon name="library" size={32} alt="" /><span><strong>Разбор ответов</strong>Объяснение можно открыть и до проверки.</span></li>
              <li><PixelIcon name="trophy" size={32} alt="" /><span><strong>Награда за прохождение</strong>Карандаш синоптика выдаётся один раз.</span></li>
            </ul>
            <button type="button" className="shift-primary" onClick={() => void start()} disabled={Boolean(busy)}>{busy === 'starting' ? 'Получаем бланк…' : 'Начать первый уровень'}</button>
            <div className="level-one-actions">
              <button type="button" className="level-one-text-button" onClick={onOpenCharacter} disabled={Boolean(busy)}>Настроить персонажа</button>
              {onOpenCourse && <button type="button" className="secondary-button" onClick={onOpenCourse} disabled={Boolean(busy)}>Карта курса</button>}
            </div>
            <p className="level-one-small">Образ можно выбрать позже. Ответы сохраняются после проверки.</p>
          </section>}
          {task && progress && !complete && <section className="level-one-card level-one-task" data-instance-id={task.instanceId}>
            <div className="level-one-task-top">
              <span className="level-one-eyebrow">Задание {checked ? progress.answered : progress.current} из {progress.total}</span>
              <div className="level-one-steps" role="progressbar" aria-label="Проверено заданий" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.answered}>
                {Array.from({ length: progress.total }, (_, i) => <span key={i} data-step={i < progress.answered ? 'done' : !checked && i === progress.answered ? 'current' : 'next'} />)}
              </div>
            </div>
            <h1 ref={heading} tabIndex={-1}>{task.question}</h1>
            {task.payload?.encoded && <div className="kn01-code" aria-label={`Кодовая группа ${task.payload.encoded}`}>{task.payload.encoded}</div>}
            {task.payload?.group && <div className="kn01-group">Группа <code>{task.payload.group}</code></div>}
            {!checked && <form onSubmit={submit} aria-label="Ответ на задание">
              {task.response.kind === 'choice' && <>
                <p className="level-one-small">Выберите вариант и нажмите «Проверить ответ».</p>
                <div className="shift-options" role="radiogroup" aria-label="Варианты ответа" onKeyDown={handleRadioGroupKeyDown}>
                  {(task.payload?.options ?? []).map((option, index) => <button key={option.id} type="button" role="radio"
                    aria-checked={draft.choiceIndex === option.id} disabled={blocked}
                    tabIndex={!blocked && (draft.choiceIndex ?? task.payload?.options?.[0]?.id) === option.id ? 0 : -1}
                    className={draft.choiceIndex === option.id ? 'is-selected' : ''}
                    onClick={() => setDraft(current => ({ ...current, choiceIndex: option.id }))}>
                    <span aria-hidden="true">{index + 1}</span>{option.label}
                  </button>)}
                </div>
              </>}
              {task.response.kind === 'numeric' && <div className="level-one-number">
                <label htmlFor="level-one-number">Числовой ответ{numericUnit ? `, ${numericUnit}` : ''}</label>
                <div>
                  <button type="button" className="level-one-sign" aria-label="Изменить знак числа" disabled={blocked}
                    onClick={() => { setDraft(current => ({ ...current, numeric: toggleLevelOneSign(current.numeric) })); input.current?.focus(); }}>±</button>
                  <input id="level-one-number" ref={input} type="text" inputMode="decimal" autoComplete="off" maxLength={80} value={draft.numeric}
                    disabled={blocked} onChange={event => setDraft(current => ({ ...current, numeric: event.target.value }))}
                    aria-invalid={invalidNumber} aria-describedby="level-one-number-help" />
                  {numericUnit && <span aria-hidden="true">{numericUnit}</span>}
                </div>
                <p id="level-one-number-help" role="status">{invalidNumber
                  ? 'Введите число без единиц измерения. Дробную часть отделите запятой или точкой.'
                  : 'Можно использовать запятую или точку. Кнопка ± меняет знак.'}</p>
              </div>}
              <button type="submit" className="shift-primary" disabled={!answerReady || blocked}>{busy === 'answer' ? 'Проверяем и сохраняем…' : 'Проверить ответ'}</button>
            </form>}
            {!checked && <div className="level-one-help">
              <button type="button" className="level-one-text-button" onClick={() => void openReference()} disabled={Boolean(busy || uncertain || session?.reference)}>
                <PixelIcon name="manuals" size={32} alt="" />{busy === 'reference' ? 'Открываем объяснение…' : session?.reference ? 'Объяснение открыто' : 'Открыть объяснение'}
              </button>
              {!session?.reference && <p>В объяснении может быть ответ. Помощь учитывается отдельно.</p>}
            </div>}
            {session?.reference && !checked && <aside className="shift-reference">
              <h2 ref={referenceHeading} tabIndex={-1}>Объяснение к заданию</h2>
              <p>{session.reference.explanation}</p><Sources sources={session.reference.sources} />
              <button type="button" className="secondary-button" disabled={blocked} onClick={returnToAnswer}>К ответу</button>
            </aside>}
            {checked && <section className={`shift-feedback ${checked.review.correct ? 'is-correct' : 'is-wrong'}`} aria-labelledby="level-one-feedback-title">
              <h2 id="level-one-feedback-title" ref={feedbackHeading} tabIndex={-1}>{checked.review.correct ? checked.review.assisted ? 'Верно с объяснением' : 'Верно' : 'Разберём ответ'}</h2>
              {checkedAnswer && <p><strong>Ваш ответ</strong> · {checkedAnswer}{numericUnit ? ` ${numericUnit}` : ''}</p>}
              {!checked.review.correct && <p><strong>Правильный ответ</strong> · {levelOneCorrectAnswer(checked.review.correctAnswer)}{numericUnit ? ` ${numericUnit}` : ''}</p>}
              <p>{checked.review.explanation}</p>
              <Sources sources={checked.review.sources} />
              <p className="level-one-small">Ответ сохранён{checked.review.assisted ? ' · объяснение использовано' : ''}.</p>
              <button type="button" className="shift-primary" onClick={advance}>{session?.status === 'completed' ? 'Посмотреть результат' : 'Следующее задание'}</button>
            </section>}
          </section>}
          {complete && session && <section className="level-one-card level-one-result">
            <div className="level-one-banner">
              <PixelIcon name="trophy-star" size={64} alt="" />
              <div><span className="level-one-eyebrow">Результат сохранён</span><h1 ref={heading} tabIndex={-1}>Первый уровень завершён</h1></div>
            </div>
            <dl className="level-one-stats">
              <div><dt>Верно</dt><dd>{session.progress.correct} / {session.progress.total}</dd></div>
              <div><dt>Верно без помощи</dt><dd>{session.unassistedCorrect}</dd></div>
              <div><dt>С объяснением</dt><dd>{session.assistedTasks}</dd></div>
            </dl>
            <RewardGrants rewards={session.rewardsGranted} onOpenRewards={onOpenRewards} />
            {!session.rewardsGranted?.length && onOpenRewards && <button type="button" className="level-one-text-button" onClick={onOpenRewards}>Открыть награды →</button>}
            <p>{needsReview ? 'Перед повторным прохождением посмотрите разбор ошибок ниже.' : session.assistedTasks > 0 ? 'Попробуйте пройти бланк ещё раз самостоятельно.' : 'Все ответы верны и даны самостоятельно.'}</p>
            <div className="level-one-actions">
              <button type="button" className="shift-primary" onClick={onStartPractice} disabled={Boolean(busy)}>Открыть учебную смену</button>
              {onOpenCourse && <button type="button" className="secondary-button" onClick={onOpenCourse} disabled={Boolean(busy)}>Карта курса</button>}
              <button type="button" className="secondary-button" onClick={() => void start()} disabled={Boolean(busy)}>{busy === 'starting' ? 'Получаем бланк…' : 'Пройти уровень ещё раз'}</button>
              <button type="button" className="level-one-text-button" onClick={onOpenCharacter} disabled={Boolean(busy)}>Настроить персонажа</button>
            </div>
          </section>}
          {session && session.review.length > 0 && !checked && <section className="level-one-journal" aria-labelledby="level-one-journal-title"><h2 id="level-one-journal-title">Разбор бланка</h2><p>Проверенные ответы этого прохождения.</p>{session.review.map((item, index) => <details key={item.instanceId}><summary><span>{index + 1}. {item.question}</span><b>{item.correct ? 'Верно' : 'Разбор'}</b></summary><p>{item.explanation}</p>{!item.correct && <p>Правильный ответ: {levelOneCorrectAnswer(item.correctAnswer)}</p>}{item.assisted && <p className="level-one-small">Объяснение было открыто до ответа.</p>}<Sources sources={item.sources} /></details>)}</section>}
          <details className="shift-desk-note level-one-note"><summary>Записка Полины</summary><blockquote><p>{SHIFT_HANDOVER_NOTE.text}</p><cite>{SHIFT_HANDOVER_NOTE.author}</cite></blockquote></details>
        </>}
    </div>
  </main>;
}
