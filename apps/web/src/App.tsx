import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, cancelPendingLogin, getSessionToken, setSessionToken, SESSION_EXPIRED_EVENT, type SessionUser } from './api';
import { GAME_MARK, GAME_TITLE } from './brand';
import { AdminLoginScreen, AdminScreen, LoginScreen, SetCodeModal } from './features/identity/IdentityScreens';
import { PixelIcon, PixelCard } from './features/ui';
import { PixelScrollArea } from './features/ui/PixelScrollArea';
import { HubModalLayer } from './features/hub/HubModalLayer';
import { HubDialog } from './features/hub/HubDialog';
import { useStationPresence } from './features/hub/useStationPresence';
import { WorldLoadBoundary } from './features/hub/WorldLoadBoundary';
import { ExitScreen } from './features/title/ExitScreen';
import { HelpScreen } from './features/help/HelpScreen';
import { ReadingRoomScreen } from './features/library/ReadingRoomScreen';
import { Settings } from './features/settings/Settings';
import { AtmosphereProvider } from './features/atmosphere/AtmosphereProvider';
import { R08_STATION_PATH, SCREEN_TITLES, pageReturnPath, returnLabel, screenSurface } from './appNavigation';

const HubScreen = lazy(() => import('./features/hub/HubScreen').then((module) => ({ default: module.HubScreen })));
const AvatarEditor = lazy(() => import('./features/avatar/AvatarEditor').then((module) => ({ default: module.AvatarEditor })));
const LibraryScreen = lazy(() => import('./features/library/LibraryScreen').then((module) => ({ default: module.LibraryScreen })));
const R08PreviewScreen = lazy(() => import('./features/art/R08PreviewScreen').then((module) => ({ default: module.R08PreviewScreen })));
const Codebook = lazy(() => import('./features/codebook/Codebook').then((module) => ({ default: module.Codebook })));
const BlitzWorkspace = lazy(() => import('./features/shift/BlitzWorkspace').then((module) => ({ default: module.BlitzWorkspace })));
const SeamlessShiftFlow = lazy(() => import('./features/shift/SeamlessShiftFlow').then((module) => ({ default: module.SeamlessShiftFlow })));
const LevelMap = lazy(() => import('./features/hub/LevelMap').then(module => ({ default: module.LevelMap })));
const LevelOneScreen = lazy(() => import('./features/levelOne/LevelOneScreen').then((module) => ({ default: module.LevelOneScreen })));
const RewardsScreen = lazy(() => import('./features/rewards/RewardsScreen').then((module) => ({ default: module.RewardsScreen })));

const ArenaScreen = lazy(() => import('./features/arena/ArenaScreen').then(module => ({ default: module.ArenaScreen })));
const FrontPracticeScreen = lazy(() => import('./features/map/FrontPracticeScreen').then(module => ({ default: module.FrontPracticeScreen })));

type StudyDestination = '/fronts' | '/cup' | '/duel' | '/shift' | '/blitz' | '/level-one' | '/course';

function closeGuestPage() {
  // A protected deep link can itself name another protected destination.
  // Cancelling login must always land the guest on a public screen.
  const parent = window.history.state?.stationParent;
  if (typeof parent === 'string' && ['/', '/campus'].includes(parent.split('?')[0])) window.history.back();
  else navigate('/', true);
}

function currentLocation(): string { return window.location.pathname + window.location.search; }
function navigate(path: string, replace = false): void {
  const current = currentLocation();
  if (!replace && path === current) return;
  // Two-way links (character ↔ rewards, level ↔ character) pop the
  // existing entry instead of adding another copy on every round trip.
  if (!replace && path === window.history.state?.stationParent && pageReturnPath(current, path) === path) {
    window.history.back();
    return;
  }
  const state = { stationParent: !replace && pageReturnPath(path, current) === current ? current : null };
  if (replace) window.history.replaceState(state, '', path);
  else window.history.pushState(state, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
function returnFromPage(): void {
  const previous = window.history.state?.stationParent;
  const target = pageReturnPath(currentLocation(), previous);
  // A direct link has no known in-app parent. Don't create a back-button loop.
  navigate(target, target !== previous);
}

function LoadingScreen({ text = 'Загрузка…', scene }: { text?: string; scene?: string }) {
  return <main className="app-shell app-loading" data-arrival={scene} aria-live="polite" aria-busy="true"><section className="panel compact-panel"><PixelIcon name="kn01" size="lg" alt="" /><h1>{text}</h1><span className="app-loading__signal" aria-hidden="true"><i /><i /><i /></span></section></main>;
}

/** Commit alongside a resolved route, so a lazy screen receives focus after loading. */
function RouteHeadingFocus() {
  useLayoutEffect(() => {
    // Set route focus before the first paint; no delayed callback may steal a user's input.
    // The station title sits between interactive controls and is hidden on phones.
    // Start at the labelled scene so the first Tab never skips those controls.
    const heading = document.querySelector<HTMLElement>('main.hub-screen, main h1') ?? document.querySelector<HTMLElement>('main');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }, []);
  return null;
}

function ArenaTvPlaceholder() {
  return <main className="station-page" aria-labelledby="arena-title"><PixelCard variant="dialog" style={{ maxWidth: 540, margin: '40px auto', textAlign: 'center' }}><span>{GAME_MARK} · режим большого экрана</span><h1 id="arena-title">Большой экран</h1><p>Трансляция матчей готовится к запуску. Открытые занятия доступны на станции.</p><button type="button" className="station-back" onClick={() => navigate('/')}>← На станцию</button></PixelCard></main>;
}

export function App() {
  const [location, setLocation] = useState(currentLocation);
  const path = location.split('?')[0];
  const query = new URLSearchParams(location.slice(path.length));
  const backTarget = pageReturnPath(location, window.history.state?.stationParent);
  const section = query.get('section');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [setCodeModalOpen, setSetCodeModalOpen] = useState(false);
  const [pendingDestination, setPendingDestination] = useState<StudyDestination | 'journal' | null>(null);
  const [exitDialogOpen, setExitDialogOpen] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [exitNotice, setExitNotice] = useState('');
  const exitInFlight = useRef(false);
  const bootAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    const onExpiredSession = () => {
      setUser(null);
      setSetCodeModalOpen(false);
      setSessionNotice('Сеанс завершён. Войдите снова, чтобы продолжить сохранённую работу.');
    };
    const onPopState = () => {
      cancelPendingLogin();
      setLocation(currentLocation());
      setLoginModalOpen(false);
      setSetCodeModalOpen(false);
      setPendingDestination(null);
      if (!exitInFlight.current) setExitDialogOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpiredSession);
    return () => { window.removeEventListener('popstate', onPopState); window.removeEventListener(SESSION_EXPIRED_EVENT, onExpiredSession); };
  }, []);

  useEffect(() => {
    document.title = `${SCREEN_TITLES[path] ?? 'Страница не найдена'} · ${GAME_TITLE}`;
  }, [path]);

  useEffect(() => {
    const guestPage = !booting && !user && ['/profile/avatar', '/rewards', '/level-one', '/course', '/shift', '/blitz', '/duel', '/cup', '/fronts'].includes(path);
    if (!guestPage && !['/archive', '/help', '/library', '/settings', '/rewards'].includes(path)) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || event.isComposing) return;
      // A dialog, the current reading mode or a search field handles Escape first.
      if (document.querySelector('dialog[open]') || (event.target instanceof Element && event.target.closest('input[type=search], textarea, [contenteditable]'))) return;
      event.preventDefault();
      if (guestPage) closeGuestPage();
      else returnFromPage();
    }
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [path, user, booting]);

  useEffect(() => {
    if (window.location.pathname === '/arena-tv') { setBooting(false); return; }
    const token = getSessionToken();
    if (!token) { setBooting(false); return; }
    let disposed = false;
    const abort = new AbortController();
    bootAbort.current = abort;
    const timer = window.setTimeout(() => abort.abort(), 8_000);
    api.me(abort.signal)
      .then((profile) => { if (!disposed && getSessionToken() === token) setUser(profile); })
      .catch((error: unknown) => {
        if (disposed || getSessionToken() !== token) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) setSessionToken(null);
        else setSessionNotice('Связь с сервером пока недоступна. Библиотека, помощь и настройки открыты.');
      })
      .finally(() => { window.clearTimeout(timer); if (!disposed) setBooting(false); });
    return () => { disposed = true; abort.abort(); window.clearTimeout(timer); bootAbort.current = null; };
  }, []);

  function openStudy(destination: StudyDestination) {
    if (booting) return;
    if (user) navigate(destination);
    else { setPendingDestination(destination); setLoginModalOpen(true); }
  }
  const startShift = () => openStudy('/shift');
  const startBlitz = () => openStudy('/blitz');
  const openCourse = () => openStudy('/course');
  const startLevelOne = () => openStudy('/level-one');
  const openRewards = () => navigate('/rewards');
  function openLevelCharacter() { navigate('/profile/avatar?section=appearance&returnTo=/level-one'); }
  function openLogin(origin?: 'journal') {
    setPendingDestination(origin ?? null);
    setLoginModalOpen(true);
  }
  function openAdmin() { navigate('/admin'); }
  function closeLogin() { cancelPendingLogin(); setLoginModalOpen(false); setPendingDestination(null); }
  function finishLogin(profile: SessionUser) {
    setUser(profile); setSessionNotice(''); setLoginModalOpen(false);
    if (pendingDestination && pendingDestination !== 'journal') navigate(pendingDestination);
    setPendingDestination(null);
  }
  function requestExit() { setExitDialogOpen(true); }
  async function finishExit() {
    if (exitInFlight.current) return;
    exitInFlight.current = true;
    cancelPendingLogin();
    setExiting(true); setExitNotice(''); bootAbort.current?.abort();
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), 8_000);
    try {
      if (getSessionToken()) await api.logout(abort.signal);
    } catch {
      setExitNotice('Вход в этом браузере закрыт. Сервер не подтвердил завершение сеанса: связь была недоступна.');
    } finally {
      window.clearTimeout(timer);
      setUser(null); setSessionNotice(''); setBooting(false);
      setLoginModalOpen(false); setSetCodeModalOpen(false); setPendingDestination(null); setExitDialogOpen(false);
      setExiting(false); exitInFlight.current = false;
      navigate('/exit', true);
    }
  }

  const activeSessionToken = getSessionToken();
  const stationPresence = useStationPresence(user && !user.roles.includes('display') && path !== '/arena-tv' && path !== '/admin' && path !== '/exit' && !exiting ? activeSessionToken : null);
  function acceptUpdatedProfile(profile: SessionUser) {
    if (activeSessionToken && getSessionToken() === activeSessionToken) {
      setUser((current) => current?.id === profile.id ? profile : current);
    }
  }

  let screen: ReactNode;
  if (path === '/arena-tv') screen = <ArenaTvPlaceholder />;
  else if (path === '/library') screen = <LibraryScreen onBack={returnFromPage} initialQuery={query.get('q') ?? ''} articleId={query.get('read')} />;
  else if (path === '/archive') screen = <ReadingRoomScreen onBack={returnFromPage} onOpenLibrary={() => navigate('/library')} onOpenHelp={() => navigate('/help')} onOpenSettings={() => navigate('/settings')} />;
  else if (path === '/art/r08') screen = <R08PreviewScreen onBack={() => navigate('/')} onVisitArchive={() => navigate('/archive?returnTo=/art/r08')} />;
  else if (path === '/codebook') screen = <Codebook isOpen onClose={returnFromPage} />;
  else if (path === '/help') screen = <HelpScreen onBack={returnFromPage} onOpenLibrary={() => navigate('/library')} onOpenSettings={() => navigate('/settings')} onOpenCampus={() => navigate('/')} onStartLevel={startLevelOne} onStartShift={startShift} />;
  else if (path === '/settings') screen = <Settings onClose={returnFromPage} />;
  else if (path === '/exit') {
    screen = getSessionToken()
      ? <main className="station-page station-exit"><section className="station-exit__card"><h1>Завершить сеанс?</h1><p>После выхода профиль будет закрыт на этом устройстве.</p><button type="button" className="station-menu-button station-menu-button--primary" onClick={requestExit}>Выйти из игры</button><button type="button" className="station-text-button" onClick={() => navigate('/')}>На станцию</button></section></main>
      : <ExitScreen onReturn={() => navigate('/')} notice={exitNotice} />;
  } else if (path === '/admin') {
    screen = booting ? <LoadingScreen text="Проверяем сессию…" /> : user?.roles.includes('admin')
      ? <AdminScreen currentUser={user} onBack={() => navigate('/')} />
      : <AdminLoginScreen currentUser={user} onLogin={(adminUser) => { setUser(adminUser); navigate('/admin', true); }} onBack={() => navigate('/')} />;
  } else if (!booting && user?.roles.includes('display') && ['/', '/campus', '/profile/avatar', '/fronts', '/duel', '/cup', '/shift', '/blitz', '/level-one', '/course', '/rewards'].includes(path)) {
    screen = <main className="station-page"><PixelCard variant="dialog"><h1>Профиль большого экрана</h1><p>Для занятий нужен учебный профиль. Этот сеанс предназначен для трансляции.</p><button type="button" className="station-back" onClick={() => navigate('/arena-tv')}>Открыть большой экран</button><button type="button" className="station-back" onClick={requestExit}>Выйти из профиля</button></PixelCard></main>;
  } else if (path === '/fronts' || path === '/duel' || path === '/cup' || path === '/profile/avatar' || path === '/shift' || path === '/blitz' || path === '/level-one' || path === '/course' || path === '/rewards') {
    screen = booting ? <LoadingScreen text="Проверяем сессию…" /> : !user
      ? <LoginScreen intent={path} onOpenAdmin={openAdmin} onLogin={(profile) => { setUser(profile); setSessionNotice(''); }} onClose={closeGuestPage} sessionNotice={sessionNotice} />
      : path === '/profile/avatar'
        ? <AvatarEditor key={user.id} user={user} onSaved={acceptUpdatedProfile}
            onBack={returnFromPage}
            onOpenRewards={openRewards}
            backLabel={returnLabel(backTarget)}
            onContinueToLevel={startLevelOne}
            initialSection={section === 'badges' || section === 'appearance' || section === 'inventory' ? section : undefined} />
        : path === '/rewards'
          ? <RewardsScreen key={user.id} user={user} onBack={returnFromPage} backLabel={returnLabel(backTarget)} onNavigate={navigate} />
        : path === '/duel' || path === '/cup'
          ? <ArenaScreen key={user.id} user={user} mode={path === '/cup' ? 'cup' : 'duel'} onBack={returnFromPage} />
        : path === '/fronts' ? <FrontPracticeScreen key={user.id} onBack={returnFromPage} />
        : path === '/course' ? <LevelMap key={user.id} user={user} fromRewards={backTarget === '/rewards'} onExit={backTarget === '/rewards' ? returnFromPage : () => navigate('/')} />
        : path === '/level-one' ? <LevelOneScreen key={user.id} onOpenCourse={openCourse} user={user} onExit={returnFromPage} onOpenCharacter={openLevelCharacter} onStartPractice={startShift} onOpenRewards={openRewards} />
        : path === '/blitz'
          ? <BlitzWorkspace key={user.id} user={user} onExit={returnFromPage} onStartPractice={startShift} onOpenFronts={() => openStudy('/fronts')} />
          : <SeamlessShiftFlow key={user.id} resultId={query.get('result')} onExit={returnFromPage}
              onRecord={id => navigate('/shift?result=' + encodeURIComponent(id), true)}
              onOpenBlitz={startBlitz} onEquipment={() => navigate('/profile/avatar?section=badges')} onOpenRewards={openRewards} />;
  } else if (path === '/' || path === '/campus') screen = <HubScreen
    user={user} onMode={openStudy} onOpenReport={id => navigate('/shift?result=' + encodeURIComponent(id))} onLoginClick={openLogin} onLogout={requestExit}
    onOpenSetCode={() => setSetCodeModalOpen(true)} onStartShift={startShift} onStartBlitz={startBlitz} onStartLevelOne={startLevelOne} onOpenCourse={openCourse}
    onOpenAvatar={() => navigate('/profile/avatar')} onOpenRewards={openRewards} onOpenAdmin={openAdmin}
    onOpenLibrary={() => navigate('/library')} onReadArticle={(title, id) => navigate('/library?q=' + encodeURIComponent(title) + '&read=' + encodeURIComponent(id))} onVisitArchive={() => {
      const useR08 = query.get('stationArt') === 'r08';
      navigate(useR08 ? `/archive?returnTo=${encodeURIComponent(R08_STATION_PATH)}` : '/archive');
    }}
    onOpenHelp={() => navigate('/help')} onOpenSettings={() => navigate('/settings')} onExit={requestExit}
    externalModalOpen={loginModalOpen || setCodeModalOpen || exitDialogOpen}
    sessionPending={booting} sessionNotice={sessionNotice} stationPresence={stationPresence}
  />;
  else screen = <main className="station-page station-exit"><section className="station-exit__card"><h1>Такой страницы пока нет</h1><p>Вернитесь на станцию: там доступны занятия, библиотека и помощь.</p><button type="button" className="station-back" onClick={() => navigate('/', true)}>На станцию</button></section></main>;

  const focusKey = ['/duel', '/cup', '/fronts', '/shift', '/blitz', '/level-one', '/course', '/profile/avatar', '/rewards', '/admin'].includes(path) ? `${path}:${booting}:${user?.id ?? 'guest'}` : path;
  const stationWorld = path === '/' || path === '/campus';
  const routeContent = <><RouteHeadingFocus key={focusKey} />{screen}</>;
  return <AtmosphereProvider surface={exiting ? 'silent' : screenSurface(path)}>
    {(path === '/level-one' || path === '/course' || path === '/shift' || path === '/blitz'
      || (path === '/profile/avatar' && query.get('returnTo') === '/level-one')) && user &&
      ['/assets/atmosphere/workrooms-r01/telegraph', '/assets/atmosphere/station-room-r01',
        '/assets/atmosphere/workrooms-r01/synoptic'].flatMap(root =>
        ['room-front.png', 'window-view.png'].map(layer =>
          <link key={root + layer} rel="preload" as="image" fetchPriority="low" href={root + '/' + layer} />))}
    <WorldLoadBoundary key={path} fallback={<main className="app-shell app-loading"><section className="panel compact-panel" role="alert"><h1>Не удалось открыть экран</h1><p>Проверьте соединение и перезагрузите страницу.</p><div className="hub-profile-actions"><button type="button" className="hub-action hub-action--primary" onClick={() => window.location.reload()}>Перезагрузить страницу</button><button type="button" className="hub-action" onClick={() => navigate('/help')}>Открыть помощь</button></div></section></main>}>
      <Suspense fallback={<LoadingScreen text="Открываем станцию…" scene={path} />}>{stationWorld || path === '/codebook' ? routeContent : <PixelScrollArea key={focusKey} label={SCREEN_TITLES[path] ?? 'Страница'} className="app-page-scroll" viewportClassName="app-page-viewport">{routeContent}</PixelScrollArea>}</Suspense>
    </WorldLoadBoundary>
    {loginModalOpen && <HubModalLayer label="Вход в учебную группу" onClose={closeLogin}><LoginScreen intent={pendingDestination} onOpenAdmin={openAdmin} onLogin={finishLogin} onClose={closeLogin} isModal /></HubModalLayer>}
    {setCodeModalOpen && user && <HubModalLayer label="Персональный код входа" onClose={() => setSetCodeModalOpen(false)}><SetCodeModal user={user} onSuccess={acceptUpdatedProfile} onClose={() => setSetCodeModalOpen(false)} /></HubModalLayer>}
    {exitDialogOpen && <HubDialog title="Завершить сеанс?" subtitle={user ? `Наблюдатель: ${user.displayName}` : 'Выход со станции'} icon="exit" onClose={() => { if (!exiting) setExitDialogOpen(false); }} footer={<div className="station-confirm-actions"><button type="button" className="hub-action" onClick={() => setExitDialogOpen(false)} disabled={exiting}>Остаться</button><button type="button" className="hub-action hub-action--primary" onClick={() => void finishExit()} disabled={exiting}>{exiting ? 'Завершаем сеанс…' : 'Выйти из игры'}</button></div>}>
      <p className="station-confirm-copy">{user ? 'Вы выйдете из профиля. Результаты и сохранённый персонаж останутся в вашей учётной записи.' : 'Музыка, фоновые звуки и игровая сцена остановятся.'}</p><p className="station-confirm-copy">Вернуться можно в любое время. Настройки этого браузера и закладки библиотеки сохранятся.</p>
    </HubDialog>}
  </AtmosphereProvider>;
}
