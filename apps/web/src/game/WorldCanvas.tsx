import { useEffect, useRef, useState } from 'react';
import {
  createWorldGame,
  normalizeWorldPreferences,
  worldAudio,
  worldBridge,
  type WorldInteractionTarget,
  type WorldUiPreferences,
} from '@synopsis/world-engine';
import { readHubPreferences, HUB_PREFERENCES_EVENT } from '../features/hub/hubPreferences';
import { getSettings } from '../features/settings/settingsStore';
import { useAmbientWeather } from '../features/atmosphere/AtmosphereProvider';
import { AUDIO_UNLOCK_EVENT, isAudioUnlocked } from '../features/atmosphere/audioGate';
import { PixelScrollArea } from '../features/ui/PixelScrollArea';

type StationView = { mode: 'overview' | 'detail'; canPanLeft: boolean; canPanRight: boolean };

/** The world receives aggregate presence; the account portrait belongs to React. */
const entranceAction: Record<string, string> = {
  codepost: 'Выбрать занятие КН-01', hall: 'Дуэль, кубок группы и разбор смен', archive: 'Библиотека и читальный зал',
  lab: 'Карточки высотного анализа', radar: 'Карточки облаков и осадков', cartography: 'Фронты на карте и карточки',
};

export function WorldCanvas({ stationPresence }: { stationPresence: number }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stationViewport = useRef<HTMLDivElement>(null);
  const [sunset, setSunset] = useState(false);
  const [showR08] = useState(() => new URLSearchParams(window.location.search).get('stationArt') === 'r08');
  const hoveredBuilding = useRef<string | null>(null);
  const [targets, setTargets] = useState<WorldInteractionTarget[]>([]);
  const [stationView, setStationView] = useState<StationView | null>(null);
  const weather = useAmbientWeather();
  const weatherRef = useRef(weather);
  const applyAudioRef = useRef<(() => void) | null>(null);
  const applyWeatherRef = useRef<(() => void) | null>(null);
  const publishPresenceRef = useRef<((online: number) => void) | null>(null);
  weatherRef.current = weather;

  function publishBuildingFocus() {
    const active = document.activeElement;
    const keyboardTarget = active instanceof HTMLElement && active.matches('[data-building-id]:focus-visible, [data-facade-id]:focus-visible')
      ? active.dataset.buildingId ?? active.dataset.facadeId ?? null : null;
    const buildingId = keyboardTarget ?? hoveredBuilding.current;
    if (hostRef.current) hostRef.current.dataset.focusedBuilding = buildingId ?? '';
    worldBridge.emit('ui:focus_building', { buildingId });
  }

  function clearBuildingHover() {
    hoveredBuilding.current = null;
    publishBuildingFocus();
  }

  useEffect(() => {
    applyWeatherRef.current?.();
    applyAudioRef.current?.();
  }, [weather]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let preferences = normalizeWorldPreferences(readHubPreferences());
    let modalOpen = false;
    let rendererReady = true;
    let activeScene = 'hub';
    let night: boolean | undefined;
    let disposed = false;
    worldAudio.setMuted(!preferences.soundEnabled || !isAudioUnlocked() || document.hidden);
    const game = createWorldGame({ parent: host, stationArt: showR08 ? 'r08' : undefined });
    publishPresenceRef.current = (online) => {
      game.registry.set('server:station_presence', online);
      worldBridge.emit('server:station_presence', online);
    };

    const applyInput = () => {
      game.registry.set('ui.modal_open', modalOpen);
      if (game.input) game.input.enabled = !modalOpen && !document.hidden && rendererReady;
      for (const scene of game.scene.getScenes(true)) {
        scene.input.enabled = !modalOpen && !document.hidden && rendererReady;
        if (scene.input.keyboard) scene.input.keyboard.enabled = !modalOpen && !document.hidden && rendererReady;
      }
    };

    // One absolute presentation snapshot survives delayed scene creation. Weather
    // stays selected when motion stops; the scene owns the static rendering.
    const applyWeather = () => {
      const presentation = {
        mode: weatherRef.current,
        animate: weatherRef.current === 'rain' && !preferences.reducedMotion &&
          !preferences.lowPower && !document.hidden && rendererReady,
      };
      game.registry.set('ui.weather', presentation);
      host.dataset.weather = presentation.mode;
      host.dataset.weatherAnimated = String(presentation.animate);
      worldBridge.emit('ui:weather', presentation);
    };
    applyWeatherRef.current = applyWeather;

    const applyAudio = () => {
      const settings = getSettings();
      const audible = preferences.soundEnabled && settings.masterVolume > 0 && isAudioUnlocked() && !document.hidden && rendererReady;
      worldAudio.setMuted(!audible);
      worldAudio.setReducedSensory(preferences.reducedMotion);
      worldAudio.setLowPower(preferences.lowPower);
      host.dataset.soundMuted = String(worldAudio.isMuted());
      if (!audible || settings.ambientVolume === 0) {
        worldAudio.stopHubAtmosphereSchedule();
        worldAudio.stopAmbient(150);
        return;
      }
      if (activeScene === 'archive') {
        worldAudio.playArchiveAmbient(450);
        if (weatherRef.current === 'rain') worldAudio.addAmbientLayer('audio.ambient.rain-soft', .18, 0, 800);
      } else if (night === undefined) {
        // The scene publishes the solar phase after textures and lights are ready.
        return;
      } else if (night) {
        worldAudio.playNightAmbient(900, weatherRef.current === 'rain');
      } else worldAudio.playHubOutdoorAmbient(weatherRef.current === 'rain', 450);
      if (night || preferences.reducedMotion || preferences.lowPower || activeScene !== 'hub') {
        worldAudio.stopHubAtmosphereSchedule();
      }
    };
    applyAudioRef.current = applyAudio;

    const applyPreferences = (value: unknown) => {
      const next = normalizeWorldPreferences(value);
      preferences = next;
      game.registry.set('ui.preferences', preferences);
      const fpsLimit = preferences.lowPower ? 30 : 60;
      if (game.loop.fpsLimit !== fpsLimit) game.loop.setFPSLimit(fpsLimit);
      for (const scene of game.scene.getScenes(true)) {
        // Decorative tweens stop; native controls and explicit actions keep working.
        scene.tweens.timeScale = preferences.reducedMotion ? 0 : 1;
        scene.events.emit('ui:preferences', preferences);
      }
      host.dataset.reducedMotion = String(preferences.reducedMotion);
      host.dataset.lowPower = String(preferences.lowPower);
      host.dataset.fpsLimit = String(fpsLimit);
      applyWeather();
      applyAudio();
      worldBridge.emit('world:preferences_applied', { ...preferences, fpsLimit });
    };

    const unsubscribers = [
      worldBridge.on('world:start_shift', () => {
        window.dispatchEvent(new CustomEvent('hub:start-shift'));
      }),
      worldBridge.on<WorldUiPreferences>('ui:preferences', applyPreferences),
      worldBridge.on<boolean>('ui:modal_open', (open) => {
        modalOpen = open === true;
        applyInput();
      }),
      worldBridge.on<{ scene: string }>('ui:open_scene', ({ scene }) => {
        if (scene !== 'hub' && scene !== 'archive') return;
        if (game.scene.isActive(scene)) return;
        const current = game.scene.getScenes(true)[0];
        if (current) current.scene.start(scene);
      }),
      worldBridge.on<string>('world:scene_ready', (scene) => {
        activeScene = scene;
        applyPreferences(preferences);
        applyInput();
        host.dataset.scene = scene;
        const viewport = stationViewport.current;
        if (viewport && scene === 'hub') viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
        if (scene !== 'hub') { setTargets([]); setStationView(null); delete host.dataset.station; }
      }),
      worldBridge.on<Record<string, unknown>>('world:characters_ready', (diagnostic) => {
        host.dataset.characters = JSON.stringify(diagnostic);
      }),
      worldBridge.on<Record<string, unknown>>('world:station_diagnostics', (diagnostic) => {
        host.dataset.station = JSON.stringify(diagnostic);
      }),
      worldBridge.on<StationView | null>('world:station_view', (view) => {
        if (!disposed) setStationView(view);
        if (!view) delete host.dataset.station;
      }),
      worldBridge.on<WorldInteractionTarget[]>('world:interaction_layout', (layout) => {
        if (!disposed) setTargets(layout);
      }),
      worldBridge.on<{lightingMode: string; phase: string; weather?: string; rainDrops?: number; rainAnimated?: boolean}>('world:environment_mode', (environment) => {
        host.dataset.lightingMode = environment.lightingMode;
        host.dataset.phase = environment.phase;
        const nextNight = environment.phase === 'night';
        if (night !== nextNight) {
          night = nextNight;
          applyAudio();
        }
        if (environment.weather !== undefined) host.dataset.renderedWeather = environment.weather;
        if (environment.rainDrops !== undefined) host.dataset.rainDrops = String(environment.rainDrops);
        if (environment.rainAnimated !== undefined) host.dataset.rainAnimated = String(environment.rainAnimated);
      }),
    ];

    const handleStoredPreferences = (event: Event) => {
      applyPreferences((event as CustomEvent<WorldUiPreferences>).detail ?? readHubPreferences());
    };
    // On tab return Chromium can leave a running Phaser loop waiting for
    // paint. Give the existing frame priority. Only a stalled foreground
    // gets one extra browser frame, never a second game loop or a manual tick.
    let resumeTimer: number | undefined;
    let resumeFrame: number | undefined;
    const cancelResume = () => {
      if (resumeTimer !== undefined) window.clearTimeout(resumeTimer);
      if (resumeFrame !== undefined) window.cancelAnimationFrame(resumeFrame);
      resumeTimer = resumeFrame = undefined;
    };
    const checkResume = () => {
      const frame = game.loop.frame;
      const waiting = () => !disposed && !document.hidden && rendererReady &&
        game.loop.running && game.loop.frame === frame;
      resumeTimer = window.setTimeout(() => {
        resumeTimer = undefined;
        if (!waiting()) return;
        resumeFrame = window.requestAnimationFrame(() => {
          resumeFrame = undefined;
          // Discard the stalled interval if this paint precedes Phaser's frame.
          if (waiting()) game.loop.resetDelta();
        });
      }, 250);
    };
    const handleVisibility = () => {
      cancelResume();
      const visible = !document.hidden && rendererReady;
      game.registry.set('ui.world_visible', visible);
      worldBridge.emit('ui:world_visible', visible);
      // Native RAF and Phaser already handle visibility. Replacing the queued
      // frame on a tab switch can stall Chromium until another frame is requested.
      if (!rendererReady) game.loop.sleep();
      else if (visible && !game.loop.running) game.loop.wake();
      else if (visible) checkResume();
      applyInput();
      applyWeather();
      applyAudio();
    };
    const handleContextLost = () => { rendererReady = false; host.dataset.context = 'lost'; handleVisibility(); };
    const handleContextRestored = () => {
      rendererReady = true;
      host.dataset.context = 'ready';
      applyPreferences(preferences);
      handleVisibility();
    };
    let rendererEventsBound = false;
    const bindRendererEvents = () => {
      if (rendererEventsBound || !game.renderer) return;
      rendererEventsBound = true;
      // Phaser 4 publishes these after renderer resource loss/restoration.
      game.renderer.on('losewebgl', handleContextLost);
      game.renderer.on('restorewebgl', handleContextRestored);
      host.dataset.context = 'ready';
    };
    applyPreferences(preferences);
    game.registry.set('ui.world_visible', !document.hidden);
    window.addEventListener(HUB_PREFERENCES_EVENT, handleStoredPreferences);
    window.addEventListener(AUDIO_UNLOCK_EVENT, applyAudio);
    document.addEventListener('visibilitychange', handleVisibility);
    game.events.once('ready', bindRendererEvents);
    bindRendererEvents();

    const diagnostics = import.meta.env.DEV && new URLSearchParams(window.location.search).get('worldDiagnostics') === '1';
    let renderCount = 0;
    let measuredAt = performance.now();
    const countRender = () => { renderCount++; };
    let diagnosticsTimer: number | undefined;
    if (diagnostics) {
      game.events.on('postrender', countRender);
      diagnosticsTimer = window.setInterval(() => {
        const now = performance.now();
        // Phaser's actualFps measures RAF callbacks before the frame limiter.
        // POST_RENDER measures frames the game actually rendered after the cap.
        host.dataset.actualFps = String(Math.round(game.loop.actualFps));
        host.dataset.renderFps = String(Math.round(renderCount * 1000 / Math.max(1, now - measuredAt)));
        host.dataset.renderer = game.renderer?.type === 2 ? 'webgl' : 'canvas';
        host.dataset.canvasWidth = String(game.canvas?.width ?? 0);
        host.dataset.canvasHeight = String(game.canvas?.height ?? 0);
        host.dataset.visibility = document.visibilityState;
        renderCount = 0;
        measuredAt = now;
      }, 1000);
    }

    return () => {
      disposed = true;
      cancelResume();
      applyAudioRef.current = null;
      applyWeatherRef.current = null;
      publishPresenceRef.current = null;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      window.removeEventListener(HUB_PREFERENCES_EVENT, handleStoredPreferences);
      window.removeEventListener(AUDIO_UNLOCK_EVENT, applyAudio);
      document.removeEventListener('visibilitychange', handleVisibility);
      game.events.off('ready', bindRendererEvents);
      game.renderer?.off('losewebgl', handleContextLost);
      game.renderer?.off('restorewebgl', handleContextRestored);
      game.events.off('postrender', countRender);
      if (diagnosticsTimer !== undefined) window.clearInterval(diagnosticsTimer);
      worldAudio.stopHubAtmosphereSchedule();
      worldAudio.stopAmbient(0);
      const ownedContext = game.renderer && 'gl' in game.renderer ? game.renderer.gl : null;
      if (ownedContext) {
        // Phaser emits DESTROY before it synchronously releases its renderer.
        // Release this detached canvas's native context afterwards as well:
        // Phaser 4's raw 1×1 texture-unit placeholder otherwise waits for GC.
        // A live canvas's context-loss/restoration path is unaffected.
        game.events.once('destroy', () => queueMicrotask(() => {
          if (!ownedContext.isContextLost()) ownedContext.getExtension('WEBGL_lose_context')?.loseContext();
        }));
      }
      game.destroy(true);
      if (game.isRunning && !game.loop.running) game.loop.wake();
    };
  }, [showR08]);

  useEffect(() => {
    publishPresenceRef.current?.(stationPresence);
  }, [stationPresence]);

  const view = (
    <>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      {targets.map((target) => (
        <button
          key={target.id}
          type="button"
          aria-label={`${target.label}. ${target.state === 'locked' ? 'Модуль готовится' : 'Открыть'}`}
          title={stationView && target.state !== 'locked' ? entranceAction[target.id] ?? target.label : target.label}
          data-building-id={target.signOnly ? undefined : target.id}
          data-facade-id={target.sign ? target.id : undefined}
          data-entrance-state={target.state}
          className={stationView ? 'station-door' : undefined}
          onFocus={publishBuildingFocus}
          onBlur={publishBuildingFocus}
          onPointerEnter={() => { hoveredBuilding.current = target.id; publishBuildingFocus(); }}
          onPointerLeave={clearBuildingHover}
          onClick={() => worldBridge.notifyBuildingClicked(target.id)}
          style={{
            position: 'absolute', left: target.x, top: target.y,
            width: target.width, height: target.height,
            padding: 0, margin: 0, border: 0, outline: showR08 ? undefined : 'none',
            background: 'transparent', cursor: 'pointer', zIndex: 2,
          }}
        >
          {stationView && target.sign && (
            <span aria-hidden="true" className="station-sign" data-compact={target.sign.compact}
              style={{ left: target.sign.x, top: target.sign.y, width: target.sign.width }}>
              <span className="station-sign__face">
                <i />
                {!target.sign.compact && target.label}
              </span>
            </span>
          )}
          {stationView && !target.sign && <span aria-hidden="true" className="station-door__marker" />}
          {showR08 && <>
            <span className="r08-entrance-icon" aria-hidden="true" />
            <span className="r08-entrance-label" aria-hidden="true">{target.label}</span>
          </>}
        </button>
      ))}
      {stationView && (
        <div className="station-pan-controls" role="group" aria-label="Вид станции">
          {!showR08 && new URLSearchParams(window.location.search).get('stationArt') !== 'r09' &&
            <button type="button" className="station-sunset" aria-pressed={sunset} aria-label="Закатная панорама"
              title={sunset ? 'Вернуть освещение по времени станции' : 'Показать площадь на закате'}
              onClick={() => { worldBridge.emit('ui:quay_sunset', !sunset); setSunset(!sunset); }}>
              <svg width="28" height="24" viewBox="0 0 28 24" aria-hidden="true" shapeRendering="crispEdges">
                <path fill="#ffb445" d="M6 15v-5h3V8h2V6h6v2h2v2h3v5zM13 0h2v4h-2zM4 4h2v2H4zM22 4h2v2h-2zM0 11h4v2H0zM24 11h4v2h-4z"/>
                <path fill="#fff3ba" d="M1 15h26v2H1zM5 19h18v2H5zM11 22h6v2h-6z"/>
              </svg>
            </button>}
          <button type="button" className="station-pan-controls__view"  data-station-view-mode={stationView.mode}
            aria-label={stationView.mode === 'overview' ? 'Приблизить' : 'Вся станция'}
            title={stationView.mode === 'overview' ? 'Приблизить' : 'Вся станция'}
            onClick={() => worldBridge.emit('ui:station_view', stationView.mode === 'overview' ? 'detail' : 'overview')}>
            <svg width="22" height="22" viewBox="0 0 22 22" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
              <path fillRule="evenodd" d="M4 1h9v2h2v2h2v8h-2v2h-2v2H5v-2H3v-2H1V5h2V3h1z M5 4v1H4v8h1v1h8v-1h1V5h-1V4z" />
              <path d="M14 13h3v2h2v2h2v4h-4v-2h-2v-2h-2v-3zM6 8h6v2H6z" />
              {stationView.mode === 'overview' && <path d="M8 6h2v6H8z" />}
            </svg>
          </button>
          {(stationView.canPanLeft || stationView.canPanRight) && <>
            <button type="button" data-station-pan="left" aria-label="Посмотреть влево"
              disabled={!stationView.canPanLeft} onClick={() => worldBridge.emit('ui:station_pan', 'left')}>
              <svg width="24" height="24" viewBox="0 0 18 18" aria-hidden="true"><path d="M13 2H9v3H6v2H3v4h3v2h3v3h4v-4h-3v-2H7V8h3V6h3Z" fill="currentColor" /></svg>
            </button>
            <button type="button" data-station-pan="right" aria-label="Посмотреть вправо"
              disabled={!stationView.canPanRight} onClick={() => worldBridge.emit('ui:station_pan', 'right')}>
              <svg width="24" height="24" viewBox="0 0 18 18" aria-hidden="true"><path d="M5 2h4v3h3v2h3v4h-3v2H9v3H5v-4h3v-2h3V8H8V6H5Z" fill="currentColor" /></svg>
            </button>
          </>}
        </div>
      )}
    </>
  );
  return (
    <div className="world-canvas-host" role="group" aria-label="Территория станции. Tab — выбор здания; Enter или пробел — открыть описание." onPointerLeave={clearBuildingHover}>
      {showR08 ? <PixelScrollArea orientation="horizontal" label="Панорама станции" className="world-canvas-r08-scroll" viewportRef={stationViewport}>
        <div className="world-canvas-r08-plane">{view}</div>
      </PixelScrollArea> : view}
    </div>
  );
}
