import { PixelIcon } from './PixelIcon';

export type StationDockModalId = 'route' | 'journal' | 'profile' | null;

export interface StationNavDockProps {
  onPrimary: () => void;
  primaryPending: boolean;
  primaryIcon: 'weather' | 'kn01' | 'trend';
  onOpenActivities: () => void;
  onOpenHelp: () => void;
  onOpenLibrary: () => void;
  onOpenProfile: () => void;
  inArchive: boolean;
  sessionPending: boolean;
  primaryLabel: string;
  primaryDescription: string;
}

/** Each visible destination is also reachable without the world renderer. */
export function StationNavDock({
  onPrimary, primaryIcon, primaryPending, onOpenActivities, onOpenHelp, onOpenLibrary, onOpenProfile,
  inArchive, sessionPending, primaryLabel, primaryDescription,
}: StationNavDockProps) {
  return (
    <nav className="hub-dock" aria-label="Действия станции">
      <button type="button" className="hub-dock__button hub-dock__guide" onClick={onOpenHelp}>
        <PixelIcon name="help" size={40} alt="" />
        <span><strong>Помощь</strong><small>Управление</small></span>
      </button>
      <button type="button" className="hub-dock__button hub-dock__route" onClick={onOpenActivities} aria-haspopup="dialog">
        <PixelIcon name="cartography" size={40} alt="" />
        <span><strong>Занятия</strong><small>Смена и блиц</small></span>
      </button>
      <button type="button" className="hub-dock__button hub-dock__primary" onClick={onPrimary} disabled={primaryPending}>
        <span className="hub-dock__plate" aria-hidden="true" />
        <PixelIcon name={primaryIcon} size={48} alt="" />
        <span><strong>{primaryLabel}</strong><small>{primaryDescription}</small></span>
        <svg className="hub-dock__arrow" aria-hidden="true" viewBox="0 0 12 18" width="12" height="18">
          <path fill="currentColor" d="M0 0h6v3h3v3h3v6H9v3H6v3H0v-3h3v-3h3V6H3V3H0z" />
        </svg>
      </button>
      <button type="button" className="hub-dock__button hub-dock__archive" onClick={onOpenLibrary}>
        <PixelIcon name={inArchive ? 'map' : 'library'} size={40} alt="" />
        <span><strong>{inArchive ? 'На площадь' : 'Библиотека'}</strong><small>{inArchive ? 'Станция' : 'Справочник'}</small></span>
      </button>
      <button type="button" className="hub-dock__button hub-dock__profile" onClick={onOpenProfile} disabled={sessionPending}>
        <img className="hub-art-icon" src="/assets/items/wardrobe/backpack.city.png" width={40} height={40} alt="" draggable={false} />
        <span><strong>Персонаж</strong><small>Снаряжение</small></span>
      </button>
    </nav>
  );
}
