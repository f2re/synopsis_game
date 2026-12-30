import { useEffect, useRef, useState } from 'react';
import { api, type PracticeResult, type PracticeReviewEntry, type ShiftProgress, type ShiftReward } from '../../api';
import { isShiftReportPath } from '../../appNavigation';
import { GAME_MARK } from '../../brand';
import { RewardGrants } from '../rewards/RewardGrants';
import { PixelIcon, PixelScrollArea } from '../ui';
import { keepTabInDialog } from '../ui/modalFocus';
import { WorkroomBackdrop } from './WorkroomBackdrop';
import { SHIFT_DEBRIEF } from './shiftLore';

export interface ReportActions {
  onExit: () => void;
  onEquipment: () => void;
  onOpenRewards: () => void;
  onOpenBlitz: () => void;
}

export function AnswerNotes({ entries }: { entries: PracticeReviewEntry[] }) {
  return <ol className="shift-journal-list">
    {entries.map(entry => <li key={entry.instanceId} className={entry.firstAttemptCorrect ? 'is-correct' : 'is-wrong'}>
      <details>
        <summary>
          <strong>{entry.answered}. {entry.question}</strong>
          <span>{!entry.correct ? 'Ошибка' : entry.retried ? 'Исправлено' : entry.assisted ? 'С помощью' : 'Верно'}</span>
        </summary>
        <p>{entry.explanation}</p>
      </details>
    </li>)}
  </ol>;
}

interface ReportProps extends ReportActions {
  progress: Pick<ShiftProgress, 'total' | 'answered' | 'correct'>;
  assisted: number;
  entries: PracticeReviewEntry[];
  reward?: ShiftReward | null;
  onContinue?: () => void;
}

export function ShiftReport({ progress, assisted, entries, reward, onExit, onContinue, onOpenBlitz, onEquipment, onOpenRewards }: ReportProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const completed = progress.total > 0 && progress.answered === progress.total;
  useEffect(() => {
    const node = dialog.current!;
    const opener = document.activeElement;
    node.showModal();
    node.querySelector('h1')?.focus({ preventScroll: true });
    return () => {
      node.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={dialog} className="shift-debrief-overlay" tabIndex={-1} aria-labelledby="shift-debrief-title"
    onKeyDown={keepTabInDialog} onCancel={event => { event.preventDefault(); if (completed) onExit(); else onContinue?.(); }}>
    <WorkroomBackdrop room="reading" interlude={completed} />
    <section className="shift-report">
      <header className="shift-report__header">
        <PixelIcon name={completed ? 'trophy' : 'kn01'} size={64} alt="" />
        <div><span>{GAME_MARK} · Дежурная смена КН-01</span>
          <h1 tabIndex={-1} id="shift-debrief-title">{completed ? SHIFT_DEBRIEF.title : 'Смена сдаётся досрочно'}</h1>
        </div>
      </header>
      <PixelScrollArea className="shift-debrief-scroll" label="Итоги смены">
        <dl className="shift-report__metrics">
          <div><dt>Проверено</dt><dd>{progress.answered} / {progress.total}</dd></div>
          <div><dt>Верно с первой попытки</dt><dd>{progress.correct}</dd></div>
          <div><dt>С помощью</dt><dd>{assisted}</dd></div>
        </dl>
        <p className="shift-report__next">{completed
          ? 'Блиц доступен. В раунде 6 заданий на 90 секунд. Отсчёт начнётся после нажатия «Начать блиц».'
          : 'Проверенные ответы сохранены. На станции нажмите «Продолжить смену». Черновик останется в этой вкладке, если браузер разрешает хранение данных.'}</p>
        {completed && <>
          <RewardGrants rewards={reward?.newRewards} onOpenRewards={onOpenRewards} />
          <div className="shift-report__links">
            <button type="button" onClick={onEquipment}>{reward?.newBadges.length ? 'Выбрать полученный знак' : 'Открыть снаряжение'}</button>
            {!reward?.newRewards?.length && <button type="button" onClick={onOpenRewards}>Открыть награды</button>}
          </div>
          {entries.length > 0 && <section aria-labelledby="shift-review-title" className="shift-report__review">
            <h2 id="shift-review-title">Разбор заданий</h2>
            <AnswerNotes entries={entries} />
          </section>}
          <details className="shift-report__mentor"><summary>Запись Ольхина</summary><p>«{SHIFT_DEBRIEF.text}»</p></details>
        </>}
      </PixelScrollArea>
      <div className="shift-report__actions">
        {completed
          ? <button type="button" className="shift-report__primary" onClick={onOpenBlitz}>К блицу · 90 с</button>
          : <button type="button" className="shift-report__primary" onClick={onContinue}>Продолжить эту смену</button>}
        <button type="button" onClick={onExit}>На станцию</button>
      </div>
    </section>
  </dialog>;
}

/** Only read an existing receipt. Even on network error, never fall through to POST /shifts. */
export function SavedShiftReport({ id, ...actions }: ReportActions & { id: string }) {
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!isShiftReportPath(`/shift?result=${id}`)) { setFailed(true); return; }
    let live = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    setFailed(false);
    api.shiftResult(id, controller.signal).then(view => {
      if (!live) return;
      if (view?.shiftId !== id || !view.completed || !view.equipment || !Array.isArray(view.review) ||
          !Number.isInteger(view.total) || view.total <= 0 || view.answered !== view.total) setFailed(true);
      else setResult(view);
    }).catch(() => { if (live) setFailed(true); }).finally(() => window.clearTimeout(timer));
    return () => { live = false; window.clearTimeout(timer); controller.abort(); };
  }, [id, retry]);
  if (result) return <ShiftReport {...actions} progress={result} assisted={result.equipment.assistedTasks} entries={result.review} reward={result.reward} />;
  return <main className="workroom-screen shift-report-wait">
    <WorkroomBackdrop room="reading" />
    <section className="shift-report">
      <h1 role="status">{failed ? 'Итоги этой смены недоступны' : 'Открываем итоги смены…'}</h1>
      {failed && <p>Проверьте подключение и выбранный профиль. Можно открыть последнюю завершённую смену из журнала.</p>}
      <div className="shift-report__actions">
        {failed && <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить</button>}
        <button type="button" onClick={actions.onExit}>На станцию</button>
      </div>
    </section>
  </main>;
}
