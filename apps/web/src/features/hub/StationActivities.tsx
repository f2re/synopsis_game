import type { ReactNode } from 'react';
import type { PracticeOverview, ShiftProgress } from '../../api';
import { PixelIcon } from '../ui/PixelIcon';
import { HubDialog } from './HubDialog';

interface LevelShortcutProps {
  label: string;
  detail: string;
  progress?: ShiftProgress;
  disabled: boolean;
  onOpen: () => void;
}

export function LevelShortcut({ label, detail, progress, disabled, onOpen }: LevelShortcutProps) {
  return <button type="button" className="hub-route-card hub-lesson" disabled={disabled} onClick={onOpen}>
    <span>
      <small>Первый уровень · КН-01</small>
      <strong>Температура и точка росы</strong>
      <small>{detail}</small>
      {progress && <i className="hub-lesson__steps" aria-hidden="true">
        {Array.from({ length: progress.total }, (_, i) => <i key={i} data-done={i < progress.answered} />)}
      </i>}
      <b>{label} ›</b>
    </span>
  </button>;
}

interface ActivityProps {
  overview?: PracticeOverview | null;
  signedIn: boolean;
  atPost: boolean;
  shortcut: ReactNode;
  sessionPending: boolean;
  onClose: () => void;
  onCourse: () => void;
  onShift: () => void;
  onFronts: () => void;
  onBlitz: () => void;
  onLibrary: () => void;
  onArchive: () => void;
}

/** The building and the dock offer the same training path. */
export function StationActivities({ atPost, shortcut, overview, signedIn, sessionPending, onClose, onCourse, onShift, onFronts, onBlitz, onLibrary, onArchive }: ActivityProps) {
  const shift = overview?.active;
  const round = overview?.blitz;
  const timed = round && round.remainingMs > 0;
  const blitzDetail = !signedIn ? 'После первой завершённой смены КН-01'
    : overview === null ? 'Откройте блиц, чтобы проверить доступ'
    : !overview ? 'Проверяем доступ…'
    : !overview.blitzEligible ? 'Завершите одну смену КН-01'
    : timed ? 'Раунд начат · отсчёт идёт'
    : round ? `Последний раунд · верно ${round.progress.correct} из ${round.progress.total}`
    : 'Открыт · 6 заданий на время';
  return <HubDialog title={atPost ? 'Кодовый пост' : 'На станции'}
    subtitle={atPost ? 'Учебные задания' : 'Занятия и материалы'} icon={atPost ? 'kn01' : 'cartography'} onClose={onClose}>
    <div className="hub-route-list">
      {shortcut}
      <button type="button" className="hub-route-card hub-route-practice" data-available={Boolean(shift)} disabled={sessionPending} onClick={onShift}>
        <PixelIcon name="kn01" size={40} alt="" />
        <span><strong>Дежурная смена КН-01</strong><small>{shift ? `Проверено ${shift.answered} из ${shift.total} · прогресс сохранён` : '10 заданий с разбором ответов'}</small></span>
        <b>{shift ? 'Продолжить' : 'К смене'} ›</b>
      </button>
      <button type="button" className="hub-route-card hub-route-blitz" data-available={overview?.blitzEligible} disabled={sessionPending} onClick={onBlitz}>
        <PixelIcon name="trend" size={40} alt="" />
        <span><strong>Блиц-практика · 90 с</strong><small>{blitzDetail}</small></span>
        <b>{timed ? 'Вернуться' : round ? 'Итоги' : 'К блицу'} ›</b>
      </button>
      <button type="button" className="hub-route-card hub-course" disabled={sessionPending} onClick={onCourse}>
        <img src="/assets/course-r10/post.png" width="48" height="48" alt="" />
        <span><strong>Карта курса КН-01</strong><small>Пять учебных смен и итоговая тренировка</small></span>
        <b>К карте ›</b>
      </button>
      {!atPost && <button type="button" className="hub-route-card hub-fronts" disabled={sessionPending} onClick={onFronts}>
        <PixelIcon name="map" size={40} alt="" />
        <span><strong>Фронты на карте</strong><small>Четыре задания на чтение знаков</small></span>
        <b>К карте ›</b>
      </button>}
      {!atPost && <div className="hub-reference-links">
        <button type="button" className="hub-route-card" onClick={onLibrary}>
          <PixelIcon name="library" size={40} alt="" /><span><strong>Библиотека понятий</strong><small>Поиск и закладки</small></span>
        </button>
        <button type="button" className="hub-route-card" onClick={onArchive}>
          <PixelIcon name="archive" size={40} alt="" /><span><strong>Архив наблюдений</strong><small>Читальный зал</small></span>
        </button>
      </div>}
    </div>
  </HubDialog>;
}
