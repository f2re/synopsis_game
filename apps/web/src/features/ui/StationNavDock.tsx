import { PixelIcon } from './PixelIcon';

export type StationDockModalId = 'route' | 'journal' | 'profile' | null;

export interface StationNavDockProps {
  onPrimary: () => void;
  primaryPending: boolean;
  primaryIcon: 'weather' | 'kn01' | 'trend';
  onOpenActivities: () => void;
  onOpenHelp: () => void;
  onBlitz: () => void;
  blitzHint: string;
  onHall: () => void;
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
  inArchive, sessionPending, onBlitz, onHall, blitzHint, primaryLabel, primaryDescription,
}: StationNavDockProps) {
  return (
    <nav className="hub-dock" aria-label="Действия станции">
      <button type="button" className="hub-dock__button hub-dock__quick" onClick={onBlitz} disabled={sessionPending}>
        <svg width="32" height="40" viewBox="0 0 16 20" shapeRendering="crispEdges" aria-hidden="true">
          <path fill="#070e24" d="M6 0h9v3h-1v2h-1v1h3v3h-1v1h-1v1h-1v1h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v1H5v1H2v-3h1v-3h1v-2H0V9h1V7h1V5h1V3h1V1h2z"/>
          <path fill="#f39332" d="M6 1h8v1h-1v2h-1v2h-1v1h4v1h-1v1h-1v1h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v1H5v1H4v-2h1v-3h1v-2H1v-1h1V8h1V6h1V4h1V2h1z"/>
          <path fill="#ffd45e" d="M6 1h7v1h-1v2h-1v1h-1v2H9v1h4v1h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v-2h1v-3H2V8h1V6h1V4h1V2h1z"/>
          <path fill="#fff8be" d="M6 1h6v1H7v2H6v2H5v2H4v1H2V8h1V6h1V4h1V2h1zM9 7h5v1H9zM7 10h1v3H7z"/>
        </svg>
        <span><strong>Блиц</strong><small>{blitzHint}</small></span>
      </button>
      <button type="button" className="hub-dock__button hub-dock__hall" onClick={onHall} aria-haspopup="dialog" aria-label="Турнирный зал · Дуэль, кубок и мой рекорд">
        <PixelIcon name="trophy-gold" size={32} alt="" />
        <span><strong>Турнир</strong><small>Дуэль · Кубок</small></span>
      </button>
      <button type="button" className="hub-dock__button hub-dock__route" onClick={onOpenActivities} aria-haspopup="dialog">
        <PixelIcon name="cartography" size={32} alt="" />
        <span><strong>Занятия</strong><small>Все режимы</small></span>
      </button>
      <button type="button" className="hub-dock__button hub-dock__primary" data-long={primaryLabel.length > 15} onClick={onPrimary} disabled={primaryPending}>
        <span className="hub-dock__plate" aria-hidden="true" />
        <PixelIcon name={primaryIcon} size={32} alt="" />
        <span><strong>{primaryLabel}</strong><small>{primaryDescription}</small></span>
        <svg className="hub-dock__arrow" aria-hidden="true" viewBox="0 0 6 10" width="12" height="20" shapeRendering="crispEdges">
          <path fill="currentColor" d="M0 0h2v1h1v1h1v1h1v1h1v2H5v1H4v1H3v1H2v1H0V8h1V7h1V6h1V4H2V3H1V2H0z" />
        </svg>
      </button>
      <button type="button" className="hub-dock__button hub-dock__archive" onClick={onOpenLibrary}>
        <PixelIcon name={inArchive ? 'map' : 'library'} size={32} alt="" />
        <span><strong>{inArchive ? 'На площадь' : 'Библиотека'}</strong><small>{inArchive ? 'Станция' : 'Справочник'}</small></span>
      </button>
      <button type="button" className="hub-dock__button hub-dock__profile" onClick={onOpenProfile} disabled={sessionPending}>
        <svg aria-hidden="true" width="32" height="32" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <path fill="#080f24" d="M6 1h4v1h2v1h1v4h2v7h-2v1H3v-1H1V7h2V3h1V2h2z" />
          <path fill="#cf8044" d="M4 4h8v10H4zM2 9h1v4H2zm11 0h1v4h-1z" />
          <path fill="#ffe0a2" d="M6 1h4v1H6zM5 3h6v1H5zM4 4h1v3H4zm1 5h6v1H5zM2 8h1v1H2zm11 0h1v1h-1z" />
          <path fill="#ffb954" d="M5 4h6v2H5zm0 6h6v2H5z" />
          <path fill="#763744" d="M4 7h8v1H4zm7 1h1v6H4v-1h7zM5 10h6v1H5z" />
          <path fill="#312437" d="M6 6h4v3H6z" />
          <path fill="#fff1ac" d="M7 6h2v2H7zM6 10h1v2H6z" />
        </svg>
        <span><strong>Персонаж</strong><small>Снаряжение</small></span>
      </button>
      <button type="button" className="hub-dock__button hub-dock__guide" onClick={onOpenHelp}>
        <PixelIcon name="help" size={32} alt="" />
        <span><strong>Помощь</strong><small>Управление</small></span>
      </button>
    </nav>
  );
}
