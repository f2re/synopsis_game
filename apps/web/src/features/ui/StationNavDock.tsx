import { PixelIcon } from './PixelIcon';

export type StationDockModalId = 'route' | 'arena' | 'journal' | 'profile' | null;

export interface StationNavDockProps {
  primary: { action: () => void; icon: 'weather' | 'kn01' | 'trend'; label: string; detail: string };
  busy: boolean;
  timed: boolean;
  onDuel: () => void;
  onTournament: () => void;
  onStartBlitz: () => void;
  activities: () => void;
  onOpenLibrary: () => void;
  onOpenAvatar: () => void;
  inArchive: boolean;
  sessionPending: boolean;
}

export function StationNavDock({
  primary, busy, timed, onStartBlitz, onDuel, onTournament, activities, onOpenLibrary, onOpenAvatar,
  inArchive, sessionPending,
}: StationNavDockProps) {
  return (
      <nav className="sunset-nav hub-dock" aria-label="Действия станции">
        <button onClick={onStartBlitz} disabled={sessionPending}><PixelIcon name="trend" size={36} alt="" /><span>Блиц<small>{timed ? 'Отсчёт идёт' : '90 секунд'}</small></span></button>
        <button onClick={onDuel} disabled={sessionPending}><PixelIcon name="team" size={36} alt="" /><span>Дуэль<small>Против бота</small></span></button>
        <button className="launch hub-dock__primary" onClick={primary.action} disabled={busy}>
          <PixelIcon name={primary.icon} size={48} alt="" />
          <span><b>{busy ? 'Занятия' : primary.label}</b><small>{busy ? 'Проверяем прогресс…' : primary.detail}</small></span>›
        </button>
        <button className="hub-dock__profile" onClick={onOpenAvatar} disabled={sessionPending}><img src="/assets/items/wardrobe/backpack.city.png" width="36" alt="" /><span>Инвентарь<small>Снаряжение</small></span></button>
        <button onClick={onTournament} disabled={sessionPending}><PixelIcon name="trophy" size={36} alt="" /><span>Турнир<small>На вылет</small></span></button>
        <button className="hub-dock__archive" onClick={onOpenLibrary}><PixelIcon name="library" size={36} alt="" /><span>{inArchive ? 'Станция' : 'Библиотека'}<small>Справочник</small></span></button>
        <button className="hub-dock__route" onClick={activities} aria-haspopup="dialog"><PixelIcon name="doc" size={36} alt="" /><span>Занятия<small>Все задания</small></span></button>
      </nav>
  );
}
