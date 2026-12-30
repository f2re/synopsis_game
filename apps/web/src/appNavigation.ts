/** Public screen routes never imply authorisation for a server-owned action. */
export const SCREEN_TITLES: Record<string, string> = {
  '/': 'Станция', '/campus': 'Станция', '/library': 'Библиотека', '/archive': 'Читальный зал',
  '/help': 'Помощь', '/settings': 'Настройки', '/codebook': 'Справочник КН-01',
  '/shift': 'Учебная смена', '/blitz': 'Блиц-практика', '/profile/avatar': 'Персонаж и инвентарь',
  '/course': 'Карта курса КН-01',
  '/fronts': 'Фронты на карте', '/duel': 'Синоптическая дуэль', '/cup': 'Кубок группы',
  '/level-one': 'Первый уровень',
  '/rewards': 'Награды',
  '/exit': 'Выход из игры', '/admin': 'Управление группами', '/arena-tv': 'Большой экран',
  '/art/r08': 'Художественный пилот R08',
};

export function screenSurface(path: string): 'home' | 'campus' | 'library' | 'help' | 'settings' | 'study' | 'silent' {
  if (path === '/' || path === '/campus') return 'campus';
  if (path === '/profile/avatar' || path === '/library' || path === '/codebook' || path === '/archive' || path === '/rewards') return 'library';
  if (path === '/help') return 'help';
  if (path === '/settings') return 'settings';
  if (path === '/fronts' || path === '/duel' || path === '/cup') return 'study';
  if (path === '/shift' || path === '/blitz' || path === '/level-one' || path === '/course') return 'study';
  return 'silent';
}

export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string') return '/';
  // Only public in-app reading/menu surfaces; no external URLs or active tasks.
  const path = value.split('?')[0];
  return ['/', '/campus', '/archive', '/library', '/help', '/settings', '/codebook', '/art/r08'].includes(path) ? value : '/';
}

export const R08_STATION_PATH = '/?stationArt=r08';

/** Both explicitly selected R08 views have an exact return destination. */
export function archiveReturnPath(search: string): '/' | '/art/r08' | typeof R08_STATION_PATH {
  const target = new URLSearchParams(search).get('returnTo');
  return target === '/art/r08' || target === R08_STATION_PATH ? target : '/';
}

/** The character editor has one explicitly supported game return, never an arbitrary URL. */
export function characterReturnPath(search: string): '/' | '/level-one' {
  return new URLSearchParams(search).get('returnTo') === '/level-one' ? '/level-one' : '/';
}

export function isShiftReportPath(path: string): boolean {
  return /^\/shift\?result=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(path);
}

/** Keep a return only for an actual, permitted edge of the in-app history.
 * In particular a reading screen must never resume a task, and a shift
 * result must not be reconstructed by opening a new shift. */
export function pageReturnPath(location: string, previous: unknown): string {
  const path = location.split('?')[0];
  const search = location.slice(path.length);
  const from = typeof previous === 'string' ? previous : '';
  const source = from.split('?')[0];
  if (path === '/course' && from === '/rewards') return from;
  // A saved receipt is read-only. Never allow a bare /shift here: it starts practice.
  if ((path === '/rewards' || location === '/profile/avatar?section=badges') &&
      isShiftReportPath(from)) return from;
  if (path === '/archive') {
    const preview = archiveReturnPath(search);
    if (preview !== '/') return preview;
  }
  if (path === '/profile/avatar') {
    if (characterReturnPath(search) === '/level-one') return '/level-one';
    if (from === '/rewards') return from;
  }
  if (path === '/rewards' && (from === '/level-one' || source === '/profile/avatar')) return from;
  if (source === '/' || source === '/campus') return from;
  if (source !== path && ['/help', '/library', '/codebook', '/settings'].includes(path)) return safeReturnPath(from);
  return '/';
}

export function returnLabel(destination: string): string {
  switch (destination.split('?')[0]) {
    case '/shift': return 'К итогам смены';
    case '/level-one': return 'К уровню';
    case '/profile/avatar': return 'К персонажу';
    case '/rewards': return 'К наградам';
    default: return 'На станцию';
  }
}
