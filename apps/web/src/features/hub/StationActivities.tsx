import type { ReactNode } from 'react';
import type { ShiftProgress } from '../../api';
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
  atPost: boolean;
  shortcut: ReactNode;
  sessionPending: boolean;
  onClose: () => void;
  onShift: () => void;
  onBlitz: () => void;
  onLibrary: () => void;
  onArchive: () => void;
}

/** The building and the dock offer the same training path. */
export function StationActivities({ atPost, shortcut, sessionPending, onClose, onShift, onBlitz, onLibrary, onArchive }: ActivityProps) {
  return <HubDialog title={atPost ? 'Кодовый пост' : 'На станции'}
    subtitle={atPost ? 'Учебные задания' : 'Занятия и материалы'} icon={atPost ? 'kn01' : 'cartography'} onClose={onClose}>
    <div className="hub-route-list">
      {shortcut}
      <button type="button" className="hub-route-card" disabled={sessionPending} onClick={onShift}>
        <PixelIcon name="kn01" size={40} alt="" />
        <span><strong>Дежурная смена КН-01</strong><small>10 заданий с разбором ответов</small></span>
        <b>К смене ›</b>
      </button>
      <button type="button" className="hub-route-card" disabled={sessionPending} onClick={onBlitz}>
        <PixelIcon name="trend" size={40} alt="" />
        <span><strong>Блиц-практика · 90 с</strong><small>После первой завершённой смены КН-01</small></span>
        <b>К блицу ›</b>
      </button>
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
