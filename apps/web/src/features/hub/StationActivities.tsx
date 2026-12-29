import { PixelIcon } from '../ui/PixelIcon';
import { HubDialog } from './HubDialog';

interface ActivityProps {
  sessionPending: boolean;
  onClose: () => void;
  onLevel: () => void;
  onShift: () => void;
  onBlitz: () => void;
  onLibrary: () => void;
  onArchive: () => void;
  levelAction: string;
}

export function StationActivities({ sessionPending, onClose, onLevel, onShift, onBlitz, onLibrary, onArchive, levelAction }: ActivityProps) {
  const training = [
    { title: 'Первый уровень', detail: 'Температура и точка росы · 6 заданий', icon: 'weather', action: levelAction, visit: onLevel },
    { title: 'Дежурная смена КН-01', detail: '10 заданий с разбором ответов', icon: 'kn01', action: 'К смене', visit: onShift },
    { title: 'Блиц-практика · 90 с', detail: 'После первой завершённой смены', icon: 'trend', action: 'К блицу', visit: onBlitz },
  ];
  return <HubDialog title="На станции" subtitle="Занятия и материалы" icon="cartography" onClose={onClose}>
    <div className="hub-route-list">
      {training.map(({ title, detail, icon, action, visit }) =>
        <button key={title} type="button" className="hub-route-card" disabled={sessionPending} onClick={visit}>
          <PixelIcon name={icon} size={40} alt="" />
          <span><strong>{title}</strong><small>{detail}</small></span>
          <b>{action} ›</b>
        </button>
      )}
      <div className="hub-reference-links">
        <button type="button" className="hub-route-card" onClick={onLibrary}>
          <PixelIcon name="library" size={40} alt="" /><span><strong>Библиотека понятий</strong><small>Поиск и закладки</small></span>
        </button>
        <button type="button" className="hub-route-card" onClick={onArchive}>
          <PixelIcon name="archive" size={40} alt="" /><span><strong>Архив наблюдений</strong><small>Читальный зал</small></span>
        </button>
      </div>
    </div>
  </HubDialog>;
}
