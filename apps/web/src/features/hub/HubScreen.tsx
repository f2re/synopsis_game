import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { WorldBridge } from '@synopsis/world-engine';
import { resolveHubRendererMode, supportsWebGL2 } from '@synopsis/world-engine/renderer-mode';
import { api, type LevelOneLobby, type PracticeOverview, type SessionUser } from '../../api';
import { GAME_TITLE } from '../../brand';
import { isSavedAvatarPortrait, SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { PixelIcon } from '../ui/PixelIcon';
import './sunset.css';
import { StationNavDock, type StationDockModalId } from '../ui/StationNavDock';
import { StudyJournal } from './StudyJournal';
import { WorldLoadBoundary } from './WorldLoadBoundary';
import { HubDialog } from './HubDialog';
import { StationHeader } from './StationHeader';
import { StationActivities, LevelShortcut } from './StationActivities';
import { usePresentationPreferences } from '../settings/settingsStore';

const WorldCanvas = lazy(() => import('../../game/WorldCanvas').then((module) => ({ default: module.WorldCanvas })));
const ExperimentalWorldCanvas = lazy(() => import('../../game/ExperimentalWorldCanvas').then((module) => ({ default: module.ExperimentalWorldCanvas })));

interface HubScreenProps {
  user: SessionUser | null;
  onLoginClick: (origin?: 'journal') => void;
  onLogout: () => void;
  onOpenSetCode: () => void;
  onOpenReport: (id: string) => void;
  onDuel: () => void;
  onTournament: () => void;
  onStartShift: () => void;
  onStartBlitz: () => void;
  onStartLevelOne: () => void;
  onOpenAvatar: () => void;
  onOpenRewards?: () => void;
  onOpenAdmin: () => void;
  onOpenLibrary: () => void;
  onVisitArchive: () => void;
  onOpenHelp: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
  externalModalOpen?: boolean;
  sessionPending?: boolean;
  sessionNotice?: string;
  stationPresence: number;
}

const facilities: Record<string, { title: string; icon: string; description: string; action?: 'archive' }> = {
  'meteo-site': { title: 'Метеоплощадка', icon: 'weather', description: 'Площадка для знакомства с метеорологическими приборами. Учебный модуль наблюдений находится в разработке.' },
  canteen: { title: 'Дежурная столовая', icon: 'observer', description: 'Место отдыха между занятиями.' },

  archive: { title: 'Архив наблюдений', icon: 'archive', description: 'Читальный зал, понятия и определения, проверенные источники и памятки. Посетите комнату или откройте библиотеку.', action: 'archive' },
  cartography: { title: 'Картографический класс', icon: 'cartography', description: 'Самостоятельный модуль анализа карт находится в разработке. Доступные учебные задания входят в смену КН-01.' },
  radar: { title: 'Радарный комплекс', icon: 'radar', description: 'Учебный модуль радиолокации находится в разработке.' },
  lab: { title: 'Аэрологический павильон', icon: 'weather', description: 'Учебный модуль аэрологии находится в разработке.' },
  hall: { title: 'Турнирный зал', icon: 'trophy', description: 'Выберите тренировку на нижней панели.' },
};

export function HubScreen({ onDuel, onTournament, user, onLoginClick, onLogout, onOpenSetCode, onOpenReport, onStartShift, onStartBlitz, onStartLevelOne, onOpenAvatar, onOpenRewards, onOpenAdmin, onOpenLibrary, onVisitArchive, onOpenHelp, onOpenSettings, onExit, externalModalOpen = false, sessionPending = false, sessionNotice = '', stationPresence }: HubScreenProps) {
  const requestedRenderer = resolveHubRendererMode();
  const rendererMode = useMemo(() => requestedRenderer === 'three2d' && supportsWebGL2() ? 'three2d' : 'legacy2d', [requestedRenderer]);
  const [classic, setClassic] = useState(() => {
    try { return localStorage.getItem('station.classic') === 'true'; } catch { return false; }
  });
  function switchView() {
    setSceneReady(false);
    setSceneError(false);
    setActiveModal(null);
    setClassic(!classic);
    try { localStorage.setItem('station.classic', String(!classic)); } catch { /* Session only. */ }
  }
  const sunset = !classic && rendererMode === 'legacy2d' && !['r08', 'r09'].includes(new URLSearchParams(window.location.search).get('stationArt') ?? '');
  const [bridgeReady, setBridgeReady] = useState(false);
  const [activeModal, setActiveModal] = useState<StationDockModalId>(null);
  const preferences = usePresentationPreferences();
  const [currentScene, setCurrentScene] = useState('hub');
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneError, setSceneError] = useState(false);
  const [slowScene, setSlowScene] = useState(false);
  const [selectedFacility, setSelectedFacility] = useState<string | null>(null);
  // The lobby belongs to one profile. Never flash the last player's score
  // or offer a fresh start while a saved attempt is still being fetched.
  const [levelOne, setLevelOne] = useState<{ owner: string; lobby: LevelOneLobby | null } | null>(null);
  const [practice, setPractice] = useState<{ owner: string; view: PracticeOverview | null } | null>(null);
  const bridge = useRef<WorldBridge | null>(null);
  const preferencesRef = useRef(preferences);
  const modalRef = useRef(Boolean(activeModal || selectedFacility || externalModalOpen));
  preferencesRef.current = preferences;
  modalRef.current = Boolean(activeModal || selectedFacility || externalModalOpen);

  // Read-only summaries keep the dock, the code post and the journal in sync.
  // No new shift or countdown is created by browsing the station.
  useEffect(() => {
    setPractice(null);
    if (!user) return;
    let active = true;
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), 8_000);
    let expiry: number | undefined;
    api.practiceOverview(abort.signal).then(view => {
      if (!active) return;
      setPractice({ owner: user.id, view });
      const blitz = view.blitz;
      if (blitz && blitz.remainingMs > 0) {
        expiry = window.setTimeout(() => {
          if (active) setPractice({ owner: user.id, view: { ...view, blitz: { ...blitz, remainingMs: 0 } } });
        }, blitz.remainingMs);
      }
    }).catch(() => { if (active) setPractice({ owner: user.id, view: null }); })
      .finally(() => window.clearTimeout(timer));
    return () => { active = false; window.clearTimeout(timer); window.clearTimeout(expiry); abort.abort(); };
  }, [user?.id]);

  useEffect(() => {
    setLevelOne(null);
    if (!user) return;
    let active = true;
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), 8_000);
    api.levelOneLobby(abort.signal)
      .then(lobby => { if (active) setLevelOne({ owner: user.id, lobby }); })
      .catch(() => { if (active) setLevelOne({ owner: user.id, lobby: null }); })
      .finally(() => window.clearTimeout(timer));
    return () => { active = false; abort.abort(); window.clearTimeout(timer); };
  }, [user?.id]);

  useEffect(() => {
    let disposed = false;
    const unsubscribers: Array<() => void> = [];
    void import('@synopsis/world-engine').then(({ worldBridge }) => {
      if (disposed) return;
      bridge.current = worldBridge;
      const applyPreferences = () => worldBridge.emit('ui:preferences', preferencesRef.current);
      unsubscribers.push(worldBridge.on('world:scene_ready', (scene: string) => {
        setCurrentScene(scene);
        setSceneReady(true);
        setSceneError(false);
        applyPreferences();
        worldBridge.emit('ui:modal_open', Boolean(modalRef.current));
      }));
      unsubscribers.push(worldBridge.on('world:load_error', () => {
        setSceneReady(false);
        setSceneError(true);
      }));
      unsubscribers.push(worldBridge.on('world:building_click', (buildingId: string) => {
        if (buildingId !== 'codepost' && !facilities[buildingId]) return;
        setActiveModal(null);
        if (buildingId === 'hall') setActiveModal('arena');
        else setSelectedFacility(buildingId);
      }));
      applyPreferences();
      // A warm renderer can announce readiness during its first mount. Install
      // these listeners before mounting it, so that event cannot be lost.
      setBridgeReady(true);
    }).catch(() => { if (!disposed) setSceneError(true); });
    return () => {
      disposed = true;
      bridge.current?.emit('ui:modal_open', false);
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      bridge.current = null;
    };
  }, []);

  useEffect(() => {
    if (sceneReady || sceneError) { setSlowScene(false); return; }
    const timeout = window.setTimeout(() => setSlowScene(true), 20_000);
    return () => window.clearTimeout(timeout);
  }, [sceneReady, sceneError]);

  useEffect(() => {
    const showProfile = () => setActiveModal('profile');
    window.addEventListener('hub:session-menu', showProfile);
    window.addEventListener('hub:start-shift', onStartShift);
    return () => {
      window.removeEventListener('hub:session-menu', showProfile);
      window.removeEventListener('hub:start-shift', onStartShift);
    };
  }, [onStartShift]);

  useEffect(() => {
    bridge.current?.emit('ui:preferences', preferences);
    document.documentElement.dataset.reducedMotion = String(preferences.reducedMotion);
    document.documentElement.dataset.lowPower = String(preferences.lowPower);
  }, [preferences.soundEnabled, preferences.reducedMotion, preferences.lowPower]);

  useEffect(() => {
    bridge.current?.emit('ui:modal_open', Boolean(activeModal || selectedFacility || externalModalOpen));
  }, [activeModal, selectedFacility, externalModalOpen]);

  function closeThen(action: () => void) {
    setActiveModal(null);
    setSelectedFacility(null);
    action();
  }

  function openScene(scene: 'hub' | 'archive') {
    setActiveModal(null);
    setSelectedFacility(null);
    if (scene === 'archive') onVisitArchive();
    else bridge.current?.emit('ui:open_scene', { scene });
  }

  const status = user && levelOne?.owner === user.id ? levelOne.lobby : undefined;
  const level = status?.session;
  const checking = sessionPending || (user && status === undefined);
  const levelLabel = checking || status === null ? 'К уровню'
    : level?.status === 'completed' ? 'Итоги уровня' : level ? 'Продолжить уровень' : 'Начать уровень';
  const detail = checking ? 'Проверяем прогресс…' : status === null ? 'Прогресс недоступен'
    : level?.status === 'completed' ? `Верно ${level.progress.correct} из ${level.progress.total}`
    : level ? `Проверено ${level.progress.answered} из ${level.progress.total}`
    : user ? 'Первый бланк · КН-01' : '6 заданий · Вход по группе';
  const view = user && practice?.owner === user.id ? practice.view : undefined;
  const busy = Boolean(checking || (user && view === undefined));
  const shift = view?.active;
  const round = view?.blitz;
  function suggestedActivity() {
    // Give a running clock priority, then offer a saved task before a new one.
    if (round && round.remainingMs > 0) {
      return { label: 'Вернуться в блиц', detail: 'Отсчёт идёт', action: onStartBlitz, icon: 'trend' as const };
    }
    if (shift) {
      return { label: 'Продолжить смену', detail: `Проверено ${shift.answered} из ${shift.total}`, action: onStartShift, icon: 'kn01' as const };
    }
    if (view?.blitzEligible && !round && level?.status !== 'active') {
      return { label: 'К блицу', detail: '6 заданий · 90 с', action: onStartBlitz, icon: 'trend' as const };
    }
    if (level?.status === 'completed' && view && !view.blitzEligible) {
      return { label: 'Начать смену', detail: '10 заданий · КН-01', action: onStartShift, icon: 'kn01' as const };
    }
    if (level?.status === 'completed' && round) {
      return { label: 'Итоги блица', detail: `Верно ${round.progress.correct} из ${round.progress.total}`, action: onStartBlitz, icon: 'trend' as const };
    }
    return { label: levelLabel, detail, action: onStartLevelOne, icon: 'weather' as const };
  }
  const primary = suggestedActivity();
  const shortcut = <LevelShortcut label={levelLabel} detail={detail} progress={level?.progress}
    disabled={sessionPending} onOpen={() => closeThen(onStartLevelOne)} />;

  const activities = () => setActiveModal('route');
  const entrances = sunset && <>
    <button className="sign radar" onClick={onOpenLibrary}>Библиотека</button>
    <button className="sign maps" onClick={onStartShift}>Карты и анализ</button>
    <button className="sign centre" onClick={activities}>Учебный центр</button>
    <button className="sign lab" onClick={onStartLevelOne}>Первый уровень</button>
    <button className="sign archive" onClick={onVisitArchive}>Архив</button>
    <button className="sign hall" onClick={onTournament}>Турнирный зал</button>
    <i className="signal-light" aria-hidden="true" />
  </>;
  return (
    <main className="game-viewport hub-screen" aria-label={GAME_TITLE} data-world-state={sceneError ? 'error' : sceneReady ? 'ready' : 'loading'}>
      <WorldLoadBoundary onError={() => { setSceneError(true); setSceneReady(false); }}><Suspense fallback={null}>{bridgeReady && (rendererMode === 'three2d'
        ? <ExperimentalWorldCanvas stationPresence={stationPresence} />
        : <WorldCanvas key={String(sunset)} stationPresence={stationPresence} entrances={entrances} />)}</Suspense></WorldLoadBoundary>
      {!sceneReady && <section className={`hub-world-status${sceneError ? ' hub-world-status--error' : slowScene ? ' hub-world-status--slow' : ''}`} role="status" aria-live="polite" aria-busy={!sceneError}>
        <PixelIcon name="kn01" size={40} alt="" />
        <h2>{sceneError ? 'Не удалось открыть вид станции' : slowScene ? 'Загрузка занимает больше времени' : 'Открываем станцию…'}</h2>
        {(sceneError || slowScene) && <><p>Библиотека, помощь и занятия доступны на нижней панели.</p><button type="button" className="hub-action" onClick={() => window.location.reload()}>Перезагрузить страницу</button></>}
        {!sceneError && !slowScene && <span className="app-loading__signal" aria-hidden="true"><i /><i /><i /></span>}
      </section>}

      <StationHeader onHelp={onOpenHelp} user={user} pending={sessionPending} onProfile={() => setActiveModal('profile')}
        onLogin={() => onLoginClick()} onJournal={() => setActiveModal('journal')} onRewards={onOpenRewards} onSettings={onOpenSettings} />

      {sessionNotice && <p className="hub-session-notice" role="status">{sessionNotice}</p>}

      <StationNavDock primary={primary} busy={busy} timed={Boolean(round?.remainingMs)}
        onStartBlitz={onStartBlitz} onDuel={onDuel} onTournament={onTournament} onOpenAvatar={onOpenAvatar}
        onOpenLibrary={currentScene === 'archive' ? () => openScene('hub') : onOpenLibrary}
        inArchive={currentScene === 'archive'} activities={activities} sessionPending={sessionPending} />
      {activeModal === 'arena' && <HubDialog title="Турнирный зал" subtitle="Тренировки" icon="trophy" onClose={() => setActiveModal(null)}>
        <div className="hub-profile-actions">
          <button className="hub-action" onClick={() => closeThen(onDuel)}>Дуэль</button>
          <button className="hub-action" onClick={() => closeThen(onTournament)}>Турнир</button>
        </div>
      </HubDialog>}

      {selectedFacility && facilities[selectedFacility] && (
        <HubDialog
          title={facilities[selectedFacility].title}
          subtitle={facilities[selectedFacility].action ? 'Занятия и материалы' : 'Раздел закрыт'}
          icon={facilities[selectedFacility].icon}
          onClose={() => setSelectedFacility(null)}
          footer={facilities[selectedFacility].action === 'archive'
              ? <><button type="button" className="hub-action hub-action--primary" onClick={() => closeThen(onOpenLibrary)}>Открыть библиотеку</button><button type="button" className="hub-action" onClick={() => openScene('archive')}>Посетить читальный зал</button></>
              : <button type="button" className="hub-action" onClick={() => setSelectedFacility(null)}>Вернуться на площадь</button>}
        >
          <p className="hub-dialog__lead">{facilities[selectedFacility].description}</p>
        </HubDialog>
      )}

      {(activeModal === 'route' || selectedFacility === 'codepost') && <StationActivities
        atPost={selectedFacility === 'codepost'} shortcut={shortcut} overview={view} signedIn={Boolean(user)}
        sessionPending={sessionPending} onClose={() => { setActiveModal(null); setSelectedFacility(null); }}
        onShift={() => closeThen(onStartShift)}
        onBlitz={() => closeThen(onStartBlitz)} onLibrary={() => closeThen(onOpenLibrary)}
        onArchive={() => openScene('archive')} />}

      {activeModal === 'journal' && (
        <HubDialog title="Журнал занятий" subtitle={user ? user.displayName : 'Ваши занятия и достижения'} icon="telegram" onClose={() => setActiveModal(null)}>
          {user && shortcut}
          <StudyJournal key={user?.id ?? 'guest'} user={user} overview={view}
            onReport={id => closeThen(() => onOpenReport(id))} onBlitz={() => closeThen(onStartBlitz)}
            onLogin={() => onLoginClick('journal')} onOpenEquipment={() => closeThen(onOpenAvatar)} />
          {user && <div className="hub-journal-links">
            <button type="button" className="hub-action" onClick={() => closeThen(onStartShift)}>{shift ? 'Продолжить смену' : 'К смене КН-01'}</button>
            {onOpenRewards && <button type="button" className="hub-action" onClick={() => closeThen(onOpenRewards)}>Все награды</button>}
          </div>}
        </HubDialog>
      )}

      {activeModal === 'profile' && (
        <HubDialog title={user ? user.displayName : 'Наблюдатель'} subtitle={user ? `Учебная группа: ${user.groupId}` : 'Добро пожаловать на станцию'} icon={user ? 'student' : 'observer'} onClose={() => setActiveModal(null)}>
          {rendererMode === 'legacy2d' && !new URLSearchParams(window.location.search).has('stationArt') &&
            <button className="hub-action" onClick={switchView}>{classic ? 'Показать станцию на закате' : 'Открыть классический вид станции'}</button>}
          {user ? <div className="hub-profile-actions">
            <div className="hub-profile-identity"><SavedAvatarPortrait portrait={user.avatarPortrait} size={80} label={`Сохранённый портрет: ${user.displayName}`} /><p>{isSavedAvatarPortrait(user.avatarPortrait) ? 'Ваш портрет для станции, смен и блица.' : 'Выберите внешность и одежду в гардеробе, затем сохраните персонажа.'}</p></div>
            <button type="button" className="hub-action hub-action--primary" onClick={() => closeThen(onOpenAvatar)}>Персонаж и инвентарь</button>
            {onOpenRewards && <button type="button" className="hub-action" onClick={() => closeThen(onOpenRewards)}>Награды и условия получения</button>}
            <button type="button" className="hub-action" onClick={() => closeThen(onOpenSetCode)}>{user.codeSet ? 'Сменить код входа' : 'Задать код входа'}</button>
            {user.roles.includes('admin') && <button type="button" className="hub-action" onClick={() => closeThen(onOpenAdmin)}>Управление группами</button>}
            <button type="button" className="hub-action" onClick={() => closeThen(onLogout)}>Выйти из игры</button>
          </div> : <>
            <p className="hub-dialog__lead">Для учебных заданий и сохранения персонажа войдите в профиль, который выдал преподаватель.</p>
            <div className="hub-guest-actions">
              <button type="button" className="hub-action hub-action--primary" onClick={() => closeThen(onLoginClick)}>Войти в учебную группу</button>
              <button type="button" className="hub-action" onClick={() => closeThen(onExit)}>Выйти из игры</button>
            </div>
          </>}
        </HubDialog>
      )}
    </main>
  );
}
