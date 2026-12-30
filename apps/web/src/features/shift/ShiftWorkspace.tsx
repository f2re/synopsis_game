import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  api,
  type FindErrorPayload,
  type EquipmentSnapshot,
  type ShiftAnswerResponse,
  type PracticeReviewEntry,
  type ShiftReference,
  type ShiftReward,
  type ShiftProgress,
  type ShiftTask,
  type StationBoardPayload,
  type StationPlotPayload,
} from '../../api';
import { levelOneNumber, toggleLevelOneSign } from '../levelOne/levelOneModel';
import { clearShiftDraft, emptyShiftDraft, readShiftDraft, saveShiftDraft, type ShiftDraft } from './shiftDraft';
import { stationPositionLabel } from './stationPositionLabel';
import { GAME_MARK } from '../../brand';
import { PixelIcon, PixelProgressBar } from '../ui';
import { handleRadioGroupKeyDown } from '../ui/radioGroupKeys';
import { FindErrorTask } from './FindErrorTask';
import { StationBoardTask } from './StationBoardTask';
import { StationPlotTask } from './StationPlotTask';
import { DigitAnatomy } from './feedback/DigitAnatomy';
import { createCodePostBridge } from '../../game/worldBridge';
import { worldAudio } from '@synopsis/world-engine';
import { OPTIONS } from '../avatar/avatarOptions';
import { isSavedAvatarPortrait, SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { WorkroomBackdrop, taskWorkroom } from './WorkroomBackdrop';
import { SHIFT_HANDOVER_NOTE } from './shiftLore';
import './ShiftWorkspace.css';

function correctAnswerText(value: unknown): string {
  if (Array.isArray(value)) return value.join(' → ');
  if (value === null || value === undefined) return '—';
  return typeof value === 'number' ? String(value).replace('.', ',') : String(value);
}

// Use only positions returned by the server. A wrong assignment can hide
// another expected cell, so colour alone would not explain how to fix it.
function PlacementReview({ task, result }: { task: ShiftTask; result: ShiftAnswerResponse }) {
  const mistakes = result.feedback.details?.components?.filter(item => !item.correct);
  if (!mistakes?.length) return null;
  return <ul className="shift-placements">
    {mistakes.map(item => {
      const observation = task.payload?.observations?.find(value => value.id === item.observationId);
      const slot = task.payload?.slots?.find(value => value.id === item.expectedSlotId);
      if (!observation || !slot) return null;
      const station = task.payload?.stations?.find(value => value.id === slot.stationId);
      return <li key={item.observationId}>{observation.label} · {observation.value} → <strong>
        {station && station.name + ', '}{stationPositionLabel(slot.x, slot.y, station?.x, station?.y)}
      </strong></li>;
    })}
  </ul>;
}

export type ShiftExitReason = 'manual' | 'completed' | 'startup-error';

export interface ShiftAnswerEvent {
  instanceId: string;
  definitionId: string;
  question: string;
  responseKind: string;
  correct: boolean;
  firstAttemptCorrect: boolean;
  explanation: string;
  principleTags: string[];
  answered: number;
  correctCount: number;
  total: number;
  assisted: boolean;
  retried: boolean;
  reward?: ShiftReward;
  assistedTasks: number;
}

interface ShiftWorkspaceProps {
  mentorButton?: ReactNode;
  onJournalLoaded?: (entries: PracticeReviewEntry[], shiftId: string) => void;
  onExit: (reason: ShiftExitReason) => void;
  onAnswerEvaluated?: (event: ShiftAnswerEvent) => void;
  onProgressChanged?: (progress: ShiftProgress, assistedTasks: number) => void;
}

export function ShiftWorkspace({ mentorButton, onJournalLoaded, onExit, onAnswerEvaluated, onProgressChanged }: ShiftWorkspaceProps) {
  const [shiftId, setShiftId] = useState('');
  const [task, setTask] = useState<ShiftTask | null>(null);
  const [progress, setProgress] = useState({ answered: 0, correct: 0, current: 1, total: 0 });
  const [contentStatus, setContentStatus] = useState('');
  const [draft, setDraft] = useState<ShiftDraft>(() => emptyShiftDraft());
  const { numeric, choiceIndex, steps, placements, selectedStationId } = draft;
  const [draftRestored, setDraftRestored] = useState(false);
  function updateDraft(patch: Partial<ShiftDraft>) {
    setDraft(current => ({ ...current, ...patch }));
  }
  const [feedback, setFeedback] = useState<ShiftAnswerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [equipment, setEquipment] = useState<EquipmentSnapshot | null>(null);
  const [reference, setReference] = useState<ShiftReference | null>(null);
  const [retryOffered, setRetryOffered] = useState(false);
  const [attempt, setAttempt] = useState<1 | 2>(1);
  const [openingReference, setOpeningReference] = useState(false);
  const [resumed, setResumed] = useState(false);
  const requestInFlight = useRef(false);
  const firstAttempt = useRef<ShiftDraft | null>(null);
  const answerInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const retryHeading = useRef<HTMLHeadingElement>(null);
  const referenceHeading = useRef<HTMLHeadingElement>(null);
  const focusNewReference = useRef(false);

  // Move focus in the commit that opens the guide. A later animation
  // frame could steal focus between selecting a number and typing its replacement.
  // A reference restored with an unfinished shift must not take focus.
  useLayoutEffect(() => {
    if (reference && focusNewReference.current) {
      focusNewReference.current = false;
      referenceHeading.current?.focus();
    }
  }, [reference]);
  const number = levelOneNumber(numeric);
  const invalidNumber = Boolean(numeric.trim()) && number === null && !/^[+−-]$/.test(numeric.trim());

  useEffect(() => {
    let active = true;
    const abort = new AbortController();
    const timeout = window.setTimeout(() => abort.abort(), 8_000);
    api.startShift(abort.signal)
      .then((started) => {
        if (!active) return;
        setShiftId(started.shiftId);
        const restored = readShiftDraft(started.shiftId, started.task, started.retryAvailable);
        firstAttempt.current = restored?.first ?? null;
        setDraft(restored?.draft ?? emptyShiftDraft(started.task));
        setDraftRestored(Boolean(restored));
        setTask(started.task);
        setProgress(started.progress);
        setContentStatus(started.contentStatus);
        setEquipment(started.equipment);
        setReference(started.reference ?? null);
        setRetryOffered(started.retryAvailable);
        setResumed(started.progress.answered > 0 || started.retryAvailable || Boolean(started.reference));
        onProgressChanged?.(started.progress, started.equipment.assistedTasks);
        onJournalLoaded?.(started.review ?? [], started.shiftId);
      })
      .catch((reason) => active && setError(abort.signal.aborted ? 'Сервер не ответил вовремя. Вернитесь на станцию и откройте смену ещё раз.' : reason instanceof Error ? reason.message : 'Не удалось начать смену'))
      .finally(() => { window.clearTimeout(timeout); if (active) setLoading(false); });
    return () => { active = false; window.clearTimeout(timeout); abort.abort(); };
  }, []);

  useEffect(() => {
    if (task && shiftId && !feedback) {
      saveShiftDraft(shiftId, task, draft, retryOffered || attempt === 2, firstAttempt.current);
    }
  }, [task, shiftId, draft, retryOffered, attempt, feedback]);

  // A previous answer can leave the page scrolled far down a map. Start
  // the next question at its heading, without summoning a phone keyboard.
  useEffect(() => {
    if (!task || loading) return;
    const status = reviewHeading.current ?? retryHeading.current;
    if (status) {
      status.focus({ preventScroll: true });
      status.scrollIntoView({ block: 'nearest' });
      status.closest('section')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('.app-page-viewport')?.scrollTo({ top: 0, behavior: 'instant' });
  }, [loading, task?.instanceId, feedback, retryOffered]);

  const canSubmit = useMemo(() => {
    if (!task || feedback || submitting || openingReference || retryOffered) return false;
    if (task.response.kind === 'numeric') return number !== null;
    if (task.response.kind === 'choice') return choiceIndex !== null;
    if (task.response.kind === 'sequence' || task.response.kind === 'dependencySequence') return steps.length > 0;
    if (task.response.kind === 'stationPlot' || task.response.kind === 'stationBoard') {
      const required = task.payload?.observations?.length ?? 0;
      return required > 0 && Object.keys(placements).length === required;
    }
    if (task.response.kind === 'findError') return Boolean(selectedStationId);
    return false;
  }, [choiceIndex, feedback, number, placements, selectedStationId, steps.length, submitting, openingReference, retryOffered, task]);

  // Finish moving focus in the same commit as the row. A later animation
  // frame can steal focus between Space down and up on a different row.
  const moveTarget = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const button = moveTarget.current;
    moveTarget.current = null;
    const row = button?.closest('.shift-sequence-row');
    if (!button || !row?.isConnected) return;
    const active = button.disabled ? row.querySelector<HTMLButtonElement>('button:enabled') : button;
    active?.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }, [steps]);

  function moveStep(index: number, direction: -1 | 1, button: HTMLButtonElement) {
    const target = index + direction;
    if (target < 0 || target >= steps.length) return;
    moveTarget.current = button;
    setDraft(current => {
      const next = [...current.steps];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...current, steps: next };
    });
  }

  function acceptAnswerResult(result: ShiftAnswerResponse) {
    if (!task) return;
    setProgress(result.progress);
    setEquipment(result.equipment);
    onProgressChanged?.(result.progress, result.equipment.assistedTasks);
    setResumed(false);
    setDraftRestored(false);
    if (result.status === 'retry-offered') {
      firstAttempt.current = draft;
      setRetryOffered(true);
      return;
    }
    clearShiftDraft(shiftId);
    setRetryOffered(false);
    setFeedback(result);
    onAnswerEvaluated?.({
      instanceId: task.instanceId,
      definitionId: task.definitionId,
      question: task.question,
      responseKind: task.response.kind,
      correct: result.feedback.correct,
      firstAttemptCorrect: result.feedback.firstAttemptCorrect,
      explanation: result.feedback.explanation,
      principleTags: [...result.feedback.principleTags],
      answered: result.progress.answered,
      correctCount: result.progress.correct,
      total: result.progress.total,
      assisted: Boolean(result.feedback.assisted),
      retried: Boolean(result.feedback.retried),
      assistedTasks: result.equipment.assistedTasks,
      reward: result.reward,
    });
    try {
      worldAudio.play(result.feedback.correct ? 'audio.feedback.synoptic-chime' : 'audio.feedback.mistake-thud',
        { volume: result.feedback.correct ? 0.35 : 0.5 });
    } catch { /* Feedback remains readable without sound. */ }
    const bridge = createCodePostBridge();
    bridge.triggerStamp(result.feedback.correct ? 'ПРИНЯТО' : 'ПРОВЕРИТЬ');
    bridge.updateStreak(result.progress.correct);
  }

  async function submit() {
    if (!task || !shiftId || !canSubmit || requestInFlight.current) return;
    requestInFlight.current = true;
    setSubmitting(true);
    setError('');
    try {
      let answer: unknown;
      if (task.response.kind === 'numeric') answer = { value: number };
      else if (task.response.kind === 'choice') answer = { choiceIndex };
      else if (task.response.kind === 'sequence' || task.response.kind === 'dependencySequence') answer = { order: steps.map((step) => step.id) };
      else if (task.response.kind === 'findError') answer = { stationId: selectedStationId };
      else answer = { placements };
      const result = await api.submitTaskAnswer(shiftId, task.instanceId, answer, attempt);
      acceptAnswerResult(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось проверить ответ');
    } finally {
      setSubmitting(false);
      requestInFlight.current = false;
    }
  }

  async function openReference() {
    if (!task || !equipment || !equipment.enabled || equipment.remaining.reference < 1 || reference || feedback || requestInFlight.current) return;
    requestInFlight.current = true;
    setOpeningReference(true); setError('');
    try {
      const result = await api.shiftReference(shiftId, task.instanceId);
      focusNewReference.current = true;
      setReference(result); setEquipment(result.equipment);
      onProgressChanged?.(progress, result.equipment.assistedTasks);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось открыть справку. Попробуйте ещё раз.');
    } finally {
      requestInFlight.current = false; setOpeningReference(false);
    }
  }

  function beginRetry() {
    setAttempt(2); setRetryOffered(false); setError('');
    window.requestAnimationFrame(() => answerInput.current?.focus());
  }

  async function reveal() {
    if (!task || requestInFlight.current) return;
    requestInFlight.current = true; setSubmitting(true); setError('');
    try {
      const result = await api.revealShiftAnswer(shiftId, task.instanceId);
      // Reveal grades the first submission, never an edited retry. Rebuild
      // the diagram from the server even after returning from another tab.
      const original = firstAttempt.current ?? emptyShiftDraft(task);
      const details = result.feedback.details;
      setDraft({
        ...original,
        selectedStationId: details?.selectedStationId ?? original.selectedStationId,
        placements: details?.components
          ? Object.fromEntries(details.components.flatMap(item => item.submittedSlotId ? [[item.observationId, item.submittedSlotId]] : []))
          : original.placements,
      });
      acceptAnswerResult(result);
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось открыть разбор.'); }
    finally { requestInFlight.current = false; setSubmitting(false); }
  }

  function advance() {
    if (!feedback) return;
    if (feedback.nextTask) {
      const nextTask = feedback.nextTask;
      // Clear the previous answer in the same render batch as the new question.
      // An effect alone can briefly combine a new task with the old explanation.
      setFeedback(null);
      setDraft(emptyShiftDraft(nextTask));
      setError('');
      firstAttempt.current = null;
      setAttempt(1);
      setRetryOffered(false);
      setReference(null);
      setTask(nextTask);
    }
    else onExit('completed');
  }

  if (loading) {
    return (
      <main className="shift-shell workroom-screen duty-desk">
        <WorkroomBackdrop />
        <section className="shift-loading" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <img src="/ui/ui_station_crest_badge_v2.png" alt="26063" className="overlay-crest" style={{ width: 52, height: 52 }} />
          <p>Готовим учебную смену…</p>
          <button type="button" className="secondary-button" onClick={() => onExit('startup-error')}>На станцию</button>
        </section>
      </main>
    );
  }
  if (error && !task) {
    return (
      <main className="shift-shell workroom-screen duty-desk">
        <WorkroomBackdrop />
        <section className="shift-loading" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <img src="/ui/ui_station_crest_badge_v2.png" alt="26063" className="overlay-crest" style={{ width: 52, height: 52 }} />
          <strong>Смена не запущена</strong>
          <p>{error}</p>
          <button className="secondary-button" onClick={() => onExit('startup-error')} style={{ marginTop: 8 }}>На станцию</button>
        </section>
      </main>
    );
  }
  if (!task) return null;

  const stationPlot = task.response.kind === 'stationPlot';
  const stationBoard = task.response.kind === 'stationBoard';
  const findError = task.response.kind === 'findError';
  const dependencySequence = task.response.kind === 'dependencySequence';
  const stationTask = stationPlot || stationBoard;
  const wideTask = stationTask || findError || dependencySequence;
  const unit = task.response.unit === 'degC' ? '°C' : task.response.unit === 'hPa' ? 'гПа' : task.response.unit;
  const selectedAnswer = task.payload?.options?.find(option => option.id === choiceIndex)?.label;
  const heldTool = OPTIONS.heldItem.find((item) => item.id === equipment?.heldItem);
  const answerBlocked = Boolean(feedback) || retryOffered || submitting || openingReference;
  // Feedback still belongs to the answered task; the server already points to
  // the next unanswered one while the player is reading this explanation.
  const displayedTaskNumber = feedback ? feedback.progress.answered : progress.current;
  const violations = feedback?.feedback.details?.violations ?? [];

  return (
    <main className={`shift-shell workroom-screen duty-desk${wideTask ? ' workroom-screen--map' : ''}`}>
      <WorkroomBackdrop room={taskWorkroom(task.response.kind)} />
      <header className="shift-topbar">
        <div className="shift-heading">
          <PixelIcon
            name="kn01"
            size="md"
            className="shift-topbar-icon"
            style={{ width: 36, height: 36, flexShrink: 0 }}
          />
          <div className="shift-heading__text">
            <span className="shift-kicker">{GAME_MARK} · учебная смена</span>
            <strong>{dependencySequence ? 'Первичный анализ' : findError ? 'Контроль наблюдений' : stationBoard ? 'Учебный планшет' : stationPlot ? 'Схема станции' : 'КН-01 SYNOP'}</strong>
          </div>
        </div>
        <div className="shift-progress-box">
          <PixelProgressBar
            value={progress.answered}
            max={progress.total}
            variant="gold"
            size="sm"
            stepText={`Задание ${displayedTaskNumber} из ${progress.total}`}
            ariaLabel="Проверено заданий"
          />
        </div>
        <button type="button" className="shift-exit" onClick={() => onExit('manual')}>
          <PixelIcon name="logout" size="sm" alt="" />
          <span>Сдать смену</span>
        </button>
      </header>

      {(resumed || draftRestored) && <p className="shift-resumed" role="status">
        {draftRestored ? 'Продолжаем смену. Восстановлен черновик ответа из этой вкладки.' : 'Продолжаем смену. Снаряжение и оставшиеся заряды восстановлены.'}
      </p>}

      <section className="shift-stage">
        <article key={task.instanceId} className={`shift-card ${wideTask ? 'shift-card-wide' : ''}`} data-task-kind={task.response.kind}>
          <div className="shift-card-meta">
            <span>Сложность {task.difficulty}</span>
            {contentStatus !== 'published' && <span className="shift-draft">Задания проходят методическую проверку.</span>}
          </div>
          <h1 ref={heading} tabIndex={-1}>{task.question}</h1>
          {task.payload?.encoded && <div className="kn01-code" aria-label={`Кодовая группа ${task.payload.encoded}`}>{task.payload.encoded}</div>}
          {task.payload?.group && <div className="kn01-group">Структура: <code>{task.payload.group}</code></div>}

          {!feedback && !retryOffered && task.response.kind === 'numeric' && (
            <div className="shift-numeric">
              <label htmlFor="shift-number">{attempt === 2 ? 'Повторная попытка' : 'Числовой ответ'}</label>
              <div>
                <button type="button" className="shift-sign" aria-label="Изменить знак числа" disabled={answerBlocked}
                  onClick={() => { updateDraft({ numeric: toggleLevelOneSign(numeric) }); answerInput.current?.focus(); }}>±</button>
                <input id="shift-number" ref={answerInput} disabled={answerBlocked} inputMode="decimal" maxLength={80} autoComplete="off"
                  value={numeric} onChange={event => updateDraft({ numeric: event.target.value })}
                  onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && canSubmit) void submit(); }}
                  aria-label="Числовой ответ" aria-describedby="shift-number-hint" aria-invalid={invalidNumber} />
                {unit && <b>{unit}</b>}
              </div>
              <p id="shift-number-hint" role="status">{invalidNumber ? 'Введите число без единиц измерения. Отделите дробную часть запятой или точкой.' : 'Подходит запятая или точка. Кнопка ± меняет знак.'}</p>
            </div>
          )}

          {!feedback && !retryOffered && task.response.kind === 'choice' && (
            <div className="shift-options" role="radiogroup" aria-label="Варианты ответа" onKeyDown={handleRadioGroupKeyDown}>
              {(task.payload?.options ?? []).map((option, index) => <button key={option.id} disabled={answerBlocked} type="button" role="radio" tabIndex={!answerBlocked && (choiceIndex ?? task.payload?.options?.[0]?.id) === option.id ? 0 : -1} aria-checked={choiceIndex === option.id} className={choiceIndex === option.id ? 'is-selected' : ''} onClick={() => updateDraft({ choiceIndex: option.id })}><span aria-hidden="true">{index + 1}</span>{option.label}</button>)}
            </div>
          )}

          {!feedback && !retryOffered && (task.response.kind === 'sequence' || dependencySequence) && (
            <div className="shift-sequence" aria-label={dependencySequence ? 'Порядок операций анализа' : 'Порядок групп'}>
              <span className="shift-sequence-help">Меняйте порядок строк стрелками ↑ и ↓.</span>
              {steps.map((step, index) => (
                <div key={step.id} className="shift-sequence-row">
                  <b>{index + 1}</b><code>{step.label}</code>
                  <div>
                    {([-1, 1] as const).map(direction => (
                      <button key={direction} type="button" onClick={event => moveStep(index, direction, event.currentTarget)}
                        onKeyDown={event => {
                          if (event.altKey || event.ctrlKey || event.metaKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
                          event.preventDefault();
                          moveStep(index, event.key === 'ArrowUp' ? -1 : 1, event.currentTarget);
                        }}
                        disabled={answerBlocked || index + direction < 0 || index + direction >= steps.length}
                        aria-label={`${direction < 0 ? 'Поднять' : 'Опустить'} ${step.label}, строка ${index + 1} из ${steps.length}`}>
                        {direction < 0 ? '↑' : '↓'}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {stationPlot && task.payload?.observations && task.payload?.slots && <StationPlotTask payload={task.payload as StationPlotPayload} placements={placements} onChange={placements => updateDraft({ placements })} disabled={answerBlocked} results={feedback?.feedback.details?.components} />}
          {stationBoard && task.payload?.observations && task.payload?.slots && task.payload?.stations && task.payload?.canvas && <StationBoardTask payload={task.payload as StationBoardPayload} placements={placements} onChange={placements => updateDraft({ placements })} disabled={answerBlocked} results={feedback?.feedback.details?.components} />}
          {findError && task.payload?.observations && task.payload?.stations && task.payload?.canvas && <FindErrorTask payload={task.payload as FindErrorPayload} selectedStationId={selectedStationId} onSelect={selectedStationId => updateDraft({ selectedStationId })} disabled={answerBlocked} feedback={feedback?.feedback.details} />}

          {retryOffered && <section className="shift-retry" aria-labelledby="shift-retry-title"><h2 ref={retryHeading} tabIndex={-1} id="shift-retry-title">Попробовать ещё раз?</h2><p>Первая попытка неверна. Потратьте один заряд повтора, чтобы решить задание ещё раз, или откройте разбор. Заряд расходуется при проверке повторного ответа.</p><div><button type="button" className="shift-primary" disabled={submitting || openingReference} onClick={beginRetry}>Повторить ответ · 1 заряд</button><button type="button" className="shift-assistance__button" disabled={submitting || openingReference} onClick={() => void reveal()}>{submitting ? 'Открываем…' : 'Показать разбор'}</button></div></section>}
          {attempt === 2 && !feedback && !retryOffered && <p className="shift-retry-note">Повторная попытка · исправление поможет разобраться, но не заменит результат первой попытки. <button type="button" disabled={submitting || openingReference} onClick={() => void reveal()}>Перейти к разбору</button></p>}

          {error && <div className="shift-error" role="alert">{error}</div>}

          {feedback ? (
            <section className={`shift-feedback ${feedback.feedback.correct ? 'is-correct' : 'is-wrong'}`}>
              <h2 className="shift-feedback-title" ref={reviewHeading} tabIndex={-1}>
                <PixelIcon name={feedback.feedback.correct ? 'trophy' : 'alert'} size="sm" />
                <span>{feedback.feedback.correct ? feedback.feedback.retried ? 'Верно после повтора' : feedback.feedback.assisted ? 'Верно с помощью' : 'Верно' : 'Ответ неверный'}</span>
              </h2>
              {feedback.feedback.assisted && <p className="shift-assisted-label">Задание выполнено с помощью. Самостоятельность учитывается отдельно.</p>}
              {task.response.kind === 'numeric' && numeric && <p>Ваш ответ <strong>{numeric} {unit}</strong></p>}
              {selectedAnswer && <p>Ваш ответ <strong>{selectedAnswer}</strong></p>}
              {!feedback.feedback.correct && !stationTask && !findError && !dependencySequence && <p><strong>Правильный ответ:</strong> {correctAnswerText(feedback.feedback.correctAnswer)} {unit}</p>}
              {!feedback.feedback.correct && stationTask && <>
                <p>Ошибочные позиции выделены красным. Ниже указаны верные места.</p>
                <PlacementReview task={task} result={feedback} />
              </>}
              {!feedback.feedback.correct && findError && <p><strong>Физическое нарушение:</strong> станция {correctAnswerText(feedback.feedback.correctAnswer)}. На планшоне она отмечена зелёным, ваш выбор — красным.</p>}
              {dependencySequence && !feedback.feedback.correct && (
                <>
                  {violations.length > 0 && <p>Сначала «{violations[0].before}», затем «{violations[0].after}».</p>}
                  {violations.length > 1 && <details className="shift-citations">
                    <summary>Нарушенные зависимости · {violations.length}</summary>
                    <ul>
                      {violations.map(item => <li key={`${item.before}-${item.after}`}>{item.before} → {item.after}</li>)}
                    </ul>
                  </details>}
                  <details className="shift-citations">
                    <summary>Один из допустимых порядков</summary>
                    {Array.isArray(feedback.feedback.correctAnswer)
                      ? <ol>{feedback.feedback.correctAnswer.map((step, index) => <li key={index}>{correctAnswerText(step)}</li>)}</ol>
                      : <p>{correctAnswerText(feedback.feedback.correctAnswer)}</p>}
                  </details>
                </>
              )}
              {dependencySequence && feedback.feedback.correct && <p>Порядок допустим. Другие линейные порядки также могут быть правильными, если сохраняют все обязательные зависимости.</p>}
              {task.payload?.encoded && (
                <DigitAnatomy
                  codeGroup={task.payload.encoded}
                  groupType={task.payload.group}
                  resolvedValue={typeof feedback.feedback.correctAnswer === 'number' ? feedback.feedback.correctAnswer : undefined}
                />
              )}
              <p>{feedback.feedback.explanation}</p>
              {feedback.feedback.sources.length > 0 && <details className="shift-citations">
                <summary>Источники и правила</summary>
                {feedback.feedback.sources.map((source) => <div className="shift-source" key={`${source.sourceId}-${source.locator}`}><strong>{source.title}</strong><span>{source.locator}</span></div>)}
              </details>}
              {feedback.completed && <section className="shift-completion-summary"><strong>Смена завершена</strong><span>С первой попытки: {feedback.progress.correct} из {feedback.progress.total} · с помощью: {feedback.equipment.assistedTasks}</span>{feedback.reward && feedback.reward.newBadges.length > 0 && <span>Получены знаки: {feedback.reward.newBadges.map((badge) => badge.name).join(', ')}</span>}</section>}
              <button className="shift-primary" type="button" onClick={advance}>{feedback.completed ? `Завершить смену · ${feedback.progress.correct}/${feedback.progress.total}` : 'Следующее задание'}</button>
            </section>
          ) : !retryOffered && <button className="shift-primary" type="button" onClick={() => void submit()} disabled={!canSubmit}>{submitting ? 'Проверяем…' : attempt === 2 ? 'Проверить повторную попытку' : 'Проверить'}</button>}
          {!feedback && !retryOffered && equipment?.enabled && <div className="shift-assistance">
            <button type="button" className="shift-assistance__button" disabled={Boolean(reference) || equipment.remaining.reference < 1 || submitting || openingReference} onClick={() => void openReference()}><img src="/assets/items/held_map_folder.png" alt="" width={28} height={28} /><span>{openingReference ? 'Открываем справку…' : reference ? 'Справка открыта' : 'Открыть справку'}<small>{reference ? 'Помощь отмечена' : `Осталось: ${equipment.remaining.reference}`}</small></span></button>
            <p>{reference ? 'Ответ будет отмечен как выполненный с помощью.' : equipment.remaining.reference > 0 ? 'Справка откроет объяснение. Ответ засчитается с помощью.' : 'Заряды справки на эту смену закончились.'}</p>
          </div>}
          {reference && !feedback && <aside className="shift-reference" aria-labelledby="shift-reference-title"><h2 ref={referenceHeading} tabIndex={-1} id="shift-reference-title">Справка к заданию</h2><span className="shift-assisted-label">С помощью</span><p>{reference.explanation}</p>{reference.sources.map((source) => <div className="shift-source" key={`${source.sourceId}-${source.locator}`}><strong>{source.title}</strong><span>{source.locator}</span></div>)}</aside>}
        </article>
        <div className="shift-tools">
          <details className="shift-context">
            <summary className="shift-context-topic-badge">
              <PixelIcon name={stationTask ? 'cartography' : dependencySequence ? 'trend' : 'doc'} size="sm" />
              <span>Как выполнить</span>
            </summary>
            <strong>{dependencySequence ? 'Конструктор зависимостей анализа' : findError ? 'Критика и физический контроль' : stationBoard ? 'Планшет приземных наблюдений' : stationPlot ? 'Нанесение данных станции' : 'Дешифрирование КН-01'}</strong>
            <p>{dependencySequence
              ? 'Здесь нет единственной правильной линейной цепочки. Расположите операции так, чтобы соблюдались обязательные зависимости методического профиля.'
              : findError
                ? 'Проверьте согласованность уже нанесённых наблюдений. Выберите станцию, в которой нарушено заданное физическое условие.'
                : stationBoard
                  ? 'Нанесите наблюдения возле соответствующих станций.'
                  : stationPlot
                    ? 'Разместите метеоэлементы по их нормативным позициям вокруг знака станции.'
                    : task.response.kind === 'sequence'
                      ? 'Перемещайте строки кнопками вверх и вниз. С клавиатуры установите фокус на кнопку строки и нажмите ↑ или ↓.'
                      : 'Сначала читаем кодовую группу, затем переводим её в физическую величину или смысл.'}</p>
          </details>
          {mentorButton}
        </div>
        {equipment && <section className="shift-equipment" aria-label="Снаряжение этой смены">
          <div className="shift-equipment__identity"><SavedAvatarPortrait portrait={equipment.avatarPortrait} size={40} label="Портрет на начало смены" missingLabel="Портрет не сохранён для этой смены" />{heldTool?.image && <img src={heldTool.image} alt="" width={44} height={44} />}<div><strong>{heldTool?.name ?? 'Без инструмента'}</strong><span>{equipment.badgeName ?? 'Учебный знак не выбран'}</span><span>{isSavedAvatarPortrait(equipment.avatarPortrait) ? 'Портрет и комплект на начало смены' : 'Портрет не сохранён для этой смены'}</span></div></div>
          <div className="shift-equipment__charges"><span>Справка <strong>{equipment.remaining.reference} / {equipment.charges.reference}</strong></span><span>Повтор <strong>{equipment.remaining.retry} / {equipment.charges.retry}</strong></span></div>
        </section>}
        <details className="shift-desk-note">
          <summary>Записка Полины</summary>
          <blockquote>
            <p>{SHIFT_HANDOVER_NOTE.text}</p>
            <cite>{SHIFT_HANDOVER_NOTE.author}</cite>
          </blockquote>
        </details>
      </section>
    </main>
  );
}
