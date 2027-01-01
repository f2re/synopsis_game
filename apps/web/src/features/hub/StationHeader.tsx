import { useEffect, useState } from 'react';
import { api, type SessionUser, type PracticeOverview } from '../../api';
import { GAME_CALLSIGN, GAME_MARK, GAME_TITLE } from '../../brand';
import { SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { PixelIcon } from '../ui/PixelIcon';
import { updateSettings, useSettings } from '../settings/settingsStore';

interface HeaderProps {
  user: SessionUser | null;
  pending: boolean;
  practice?: PracticeOverview | null;
  onCourse: () => void;
  onShift: () => void;
  onProfile: () => void;
  onLogin: () => void;
  onJournal: () => void;
  onRewards?: () => void;
  onSettings: () => void;
}

function StationClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(timer);
  }, []);
  return <time dateTime={now.toISOString()} className="station-time">
    <strong>{now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} <span>UTC</span></strong>
    <small>{now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })}</small>
  </time>;
}

function StationSound({ onSettings }: Pick<HeaderProps, 'onSettings'>) {
  const { soundEnabled, masterVolume, musicEnabled, musicVolume, ambientVolume, sfxVolume } = useSettings();
  const inaudible = !masterVolume || !(ambientVolume || sfxVolume || (musicEnabled && musicVolume));
  const enabled = soundEnabled && !inaudible;
  const label = inaudible ? 'Настроить громкость' : enabled ? 'Выключить звук' : 'Включить звук';
  return <button type="button" className="hub-icon-button hub-sound" title={label} aria-label={label}
    aria-pressed={inaudible ? undefined : enabled}
    onClick={() => inaudible ? onSettings() : updateSettings({ soundEnabled: !soundEnabled })}>
    <svg width="32" height="32" viewBox="0 0 16 16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M1 6h3V5h1V4h1V3h2v10H6v-1H5v-1H4v-1H1z" />
      <path fill="#527ba9" d="M2 7h2v2H2zm4 3h1v1H6z" />
      {enabled ? <path d="M10 5h1v1h1v4h-1v1h-1V9h1V7h-1zm2-3h1v1h1v2h1v6h-1v2h-1v1h-1v-2h1v-2h1V6h-1V4h-1z" />
        : <path fill="#ffad93" d="M10 6h1v1h1v1h1V7h1V6h1v2h-1v1h1v2h-1v-1h-1V9h-1v1h-1v1h-1V9h1V8h-1z" />}
    </svg>
  </button>;
}

/** Display only results for the current profile. A missing response is never
 * presented as an unsuccessful attempt. Opening the station starts no run. */
function CourseMeter({ user, pending, onCourse }: Pick<HeaderProps, 'user' | 'pending' | 'onCourse'>) {
  const [summary, setSummary] = useState<{ owner: string; done: number; total: number } | null>(null);
  const id = user?.id;
  useEffect(() => {
    setSummary(null);
    if (!id) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    api.course(controller.signal).then(stages => {
      if (!controller.signal.aborted && stages.length) {
        setSummary({ owner: id, done: stages.filter(stage => stage.done).length, total: stages.length });
      }
    }).catch(() => { /* The course screen owns error handling and retry. */ })
      .finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [id]);
  const score = summary?.owner === id ? summary : null;
  return <button type="button" className="station-meter station-meter--course" disabled={pending} onClick={onCourse}>
    <PixelIcon name="rank-up" size={32} alt="" />
    <span><strong>Курс КН-01</strong>
      {score ? <span className="station-meter__progress"><meter min={0} max={score.total} value={score.done} aria-label="Пройдено этапов" />
        <small>{score.done}/{score.total}</small></span> : <small>Карта курса</small>}
    </span>
  </button>;
}

export function StationHeader({ user, pending, onCourse, onShift, practice, onProfile, onLogin, onJournal, onRewards, onSettings }: HeaderProps) {
  return <header className="hub-topbar" aria-label="Состояние станции">
    <div className="hub-account">
      <button type="button" className="hub-profile-button" onClick={onProfile} aria-haspopup="dialog"
        disabled={pending} aria-label={user ? `Профиль: ${user.displayName}` : 'Профиль наблюдателя и выход'}>
        {user ? <SavedAvatarPortrait portrait={user.avatarPortrait} size={40} label={`Сохранённый портрет: ${user.displayName}`} />
          : <PixelIcon name="observer" size={32} alt="" />}
        <span className="hub-profile-button__copy">
          <strong>{user?.displayName ?? 'Наблюдатель'}</strong>
          <small>{pending ? 'Открываем профиль…' : user?.groupId ?? 'Гостевой режим'}</small>
        </span>
      </button>
      {!user && <button type="button" className="hub-login" disabled={pending} onClick={onLogin} aria-haspopup="dialog">Войти</button>}
    </div>
    <CourseMeter user={user} onCourse={onCourse} pending={pending} />
    <h1 className="hub-station-title" aria-label={GAME_TITLE}>
      <strong>{GAME_MARK}</strong><span>{GAME_CALLSIGN}</span>
    </h1>
    <button type="button" className="station-meter station-meter--shift" disabled={pending} onClick={onShift}
      title={practice?.active ? 'Вернуться к заданиям смены' : practice?.latest ? 'Последняя смена · ответы с первой попытки' : 'Открыть дежурную смену'}>
      <PixelIcon name="chart" alt="" size={32} />
      <span><strong>{practice?.active ? 'Смена идёт' : 'Смена КН-01'}</strong>
        <small>{practice?.active ? `Пройдено ${practice.active.answered}/${practice.active.total}`
          : practice?.latest ? `Сразу ${practice.latest.correct}/${practice.latest.total}` : '10 заданий'}</small>
      </span>
    </button>
    <div className="hub-topbar__actions">
      <StationClock />
      {onRewards && <button type="button" className="hub-icon-button hub-rewards-button" aria-label="Награды" title="Награды" disabled={pending} onClick={onRewards}><PixelIcon name="trophy-star" size={32} alt="" /></button>}
      <button type="button" className="hub-icon-button" aria-label="Журнал занятий" aria-haspopup="dialog" title="Журнал занятий" disabled={pending} onClick={onJournal}><PixelIcon name="telegram" size={32} alt="" /></button>
      <StationSound onSettings={onSettings} />
      <button type="button" className="hub-icon-button" aria-label="Настройки" title="Настройки" onClick={onSettings}><PixelIcon name="settings" size={32} alt="" /></button>
    </div>
  </header>;
}
