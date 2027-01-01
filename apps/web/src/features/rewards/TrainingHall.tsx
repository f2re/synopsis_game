import { usePersonalSummary } from './usePersonalSummary';
import { useState } from 'react';
import { api, type PracticeOverview, type PracticeResult, type PracticeScore, type SessionUser } from '../../api';
import { SavedAvatarPortrait, isSavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import './training-hall.css';

interface TrainingHallProps {
  user: SessionUser | null;
  onLogin: () => void;
  onStartShift: () => void;
  onMode: (mode: '/duel' | '/cup') => void;
  onStartBlitz: () => void;
  onOpenCourse: () => void;
  onClose: () => void;
}

function Retry({ retry, label }: { retry: () => void; label: string }) {
  return <div className="hall-message" role="alert"><p>{label}</p>
    <button type="button" onClick={retry}>Повторить загрузку</button></div>;
}

function Review({ score, label }: { score: PracticeScore; label: string }) {
  const [load] = useState(() => (signal: AbortSignal) => api.shiftResult(score.shiftId, signal).then(result => {
    if (result.shiftId !== score.shiftId || !result.completed || result.total !== score.total ||
      result.correct !== score.correct || !Array.isArray(result.review)) throw new Error('shift_mismatch');
    return result;
  }));
  const { data, error, retry } = usePersonalSummary<PracticeResult>(load);
  const [position, setPosition] = useState<number | null>(null);
  if (error) return <Retry retry={retry} label="Не удалось открыть разбор смены." />;
  if (!data) return <p role="status">Загружаем разбор…</p>;
  const entries = data.review;
  const firstMistake = entries.findIndex(item => !item.firstAttemptCorrect);
  const selected = position ?? Math.max(0, firstMistake);
  const entry = entries[selected];
  if (!entry) return <p role="status">Для этой смены доступен только итоговый счёт.</p>;
  return <section className="hall-review" aria-label="Разбор смены">
    <div className="hall-review__top"><h4>{label}</h4><span>Задание {selected + 1} из {entries.length}</span></div>
    <div className="hall-tape" role="group" aria-label="Выберите задание для разбора">
      {entries.map((item, i) => <button type="button" key={item.instanceId} aria-pressed={i === selected}
        aria-label={`Задание ${i + 1}. ${item.firstAttemptCorrect ? 'Верно с первой попытки' : 'Ошибка в первой попытке'}`}
        data-correct={item.firstAttemptCorrect} onClick={() => setPosition(i)}>{i + 1}
        <span aria-hidden="true">{item.firstAttemptCorrect ? '✓' : '×'}</span>
      </button>)}
    </div>
    <div className="hall-answer" aria-live="polite" aria-atomic="true">
      <p><strong>{entry.question}</strong></p>
      <p><span data-correct={entry.firstAttemptCorrect}>{entry.firstAttemptCorrect ? 'Верно с первой попытки.' :
        entry.correct ? 'Исправлено при повторе.' : 'Ошибка.'}</span>{entry.assisted && ' С помощью снаряжения.'} {entry.explanation}</p>
    </div>
  </section>;
}

function Score({ score, title, icon, selected, choose }: {
  score: PracticeScore; title: string; icon: React.ReactNode; selected: boolean; choose?: () => void;
}) {
  const body = <>
    {icon}
    <span className="hall-side__legend">
      <span>{title}</span>
      <span className="hall-meter" aria-hidden="true">
        {Array.from({ length: score.total }, (_, i) => <i key={i} data-lit={i < score.correct} />)}
      </span>
    </span>
    <strong>{score.correct}<small> / {score.total}</small></strong>
  </>;
  return choose ? <button type="button" className="hall-side" aria-pressed={selected}
    onClick={choose}>{body}</button> : <div className="hall-side">{body}</div>;
}

function HallBoard({ user, onStartShift, onStartBlitz, onOpenCourse }: TrainingHallProps & { user: SessionUser }) {
  const { data, error, retry } = usePersonalSummary<PracticeOverview>(api.practiceOverview);
  const [compare, setCompare] = useState(false);
  if (error) return <Retry retry={retry} label="Не удалось получить результаты смен. Проверьте соединение." />;
  if (!data) return <p className="hall-message" role="status">Загружаем результаты смен…</p>;
  const { latest, active, challenge } = data;
  const best = challenge?.best;
  const prior = challenge?.previousBest;
  const improved = Boolean(latest && prior && latest.correct > prior.correct);
  const other = improved ? prior : best;
  const otherLabel = improved ? 'Прежний рекорд' : 'Личный рекорд';
  const canCompare = other && latest && other.shiftId !== latest.shiftId;
  const shown = compare && canCompare ? other : latest;
  const goal = best && Math.min(best.correct + 1, best.total);
  const perfect = best && best.correct === best.total;
  return <>
    <div className="hall-stage">
      <h3>Моя лучшая смена</h3>
      {latest ? <div className="hall-scores">
        <Score score={latest} title="Последняя смена" selected={!compare} choose={canCompare ? () => setCompare(false) : undefined}
          icon={isSavedAvatarPortrait(user.avatarPortrait) ? <SavedAvatarPortrait size={80} portrait={user.avatarPortrait} /> :
            <img src="/ui/icons/icon_profile_observer_64.png" width="64" height="64" alt="" />} />
        <div className="hall-cup" aria-hidden="true" />
        {other ? <Score score={other} title={otherLabel} selected={compare} choose={canCompare ? () => setCompare(true) : undefined}
          icon={<img src="/ui/icons/icon_trophy_star_64.png" width="64" height="64" alt="" />} />
          : <div className="hall-side">Рекорд этого набора появится после новой смены.</div>}
      </div> : <div className="hall-cup" aria-hidden="true" />}
      <p className="hall-summary" role="status">{best && latest ?
        <>{improved && <b>Новый рекорд! </b>}{perfect ? 'Повторите лучший результат' : 'Цель на следующую смену'} — {goal} из {best.total} с первой попытки.</>
        : 'Завершите учебную смену, чтобы установить личный рекорд.'}</p>
    </div>
    {shown && <Review key={shown.shiftId} score={shown} label={compare ? otherLabel : 'Последняя смена'} />}
    {!latest && <p className="hall-rules">В зачёт идут верные ответы с первой попытки. Вернитесь сюда после смены, чтобы разобрать ошибки и сравнить результат с лучшим.</p>}
    {active && <p className="hall-rules">Ваша смена уже идёт. Проверено заданий {active.answered} из {active.total}.</p>}
    <div className="hall-actions">
      <button type="button" onClick={onOpenCourse}>Карта курса</button>
      <button type="button" className="hall-primary" onClick={onStartShift}>{active ? 'Продолжить смену' : 'Начать смену'}</button>
      {data.blitzEligible && <button type="button" onClick={onStartBlitz}>К блицу</button>}
    </div>
  </>;
}

export function TrainingHall(props: TrainingHallProps) {
  const { user, onLogin, onClose } = props;
  const display = user?.roles.includes('display');
  return <section className="training-hall" aria-label="Личное соревнование">
    {!display && <div className="hall-modes">
      <button type="button" onClick={() => props.onMode('/duel')}><strong>Синоптическая дуэль</strong><span>Два игрока · три раунда</span></button>
      <button type="button" onClick={() => props.onMode('/cup')}><strong>Кубок группы</strong><span>Четыре игрока · матч 2 × 2 или личный кубок</span></button>
    </div>}
    {user && !display ? <HallBoard key={user.id} {...props} user={user} /> : <>
      <div className="hall-stage">
        <h3>Моя лучшая смена</h3>
        <div className="hall-cup" aria-hidden="true" />
        <p className="hall-summary">Установите свой рекорд по числу верных ответов с первой попытки.</p>
      </div>
      <p className="hall-rules">{display ? 'Для личного соревнования нужен учебный профиль.' :
        'Войдите в учебную группу, чтобы пройти смену, сравнить результаты и разобрать ошибки.'}</p>
      <div className="hall-actions">
        <button type="button" onClick={onClose}>На станцию</button>
        {!display && <button type="button" onClick={onLogin} className="hall-primary">Войти в учебную группу</button>}
      </div>
    </>}
  </section>;
}
