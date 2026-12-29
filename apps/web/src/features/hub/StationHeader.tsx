import { useEffect, useState } from 'react';
import type { SessionUser } from '../../api';
import { GAME_CALLSIGN, GAME_MARK, GAME_TITLE } from '../../brand';
import { SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { PixelIcon } from '../ui/PixelIcon';
import { updateSettings, useSettings } from '../settings/settingsStore';
import { HubIcon } from './HubIcon';

interface HeaderProps {
  user: SessionUser | null;
  pending: boolean;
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

export function StationHeader({ user, pending, onProfile, onLogin, onJournal, onRewards, onSettings }: HeaderProps) {
  return <header className="hub-topbar" aria-label="Состояние станции">
    <div className="hub-account">
      <button type="button" className="hub-profile-button" onClick={onProfile} aria-haspopup="dialog"
        disabled={pending} aria-label={user ? `Профиль: ${user.displayName}` : 'Профиль наблюдателя и выход'}>
        {user ? <SavedAvatarPortrait portrait={user.avatarPortrait} size={40} label={`Сохранённый портрет: ${user.displayName}`} />
          : <HubIcon name="observer" size={40} />}
        <span className="hub-profile-button__copy">
          <strong>{user?.displayName ?? 'Наблюдатель'}</strong>
          <small>{pending ? 'Открываем профиль…' : user?.groupId ?? 'Гостевой режим'}</small>
        </span>
      </button>
      {!user && <button type="button" className="hub-login" disabled={pending} onClick={onLogin} aria-haspopup="dialog">Войти</button>}
    </div>
    <h1 className="hub-station-title" aria-label={GAME_TITLE}>
      <strong>{GAME_MARK}</strong><span>{GAME_CALLSIGN}</span>
    </h1>
    <div className="hub-topbar__actions">
      <StationClock />
      {onRewards && <button type="button" className="hub-icon-button hub-rewards-button" aria-label="Награды" title="Награды" disabled={pending} onClick={onRewards}><PixelIcon name="trophy-star" size={36} alt="" /></button>}
      <button type="button" className="hub-icon-button" aria-label="Журнал занятий" aria-haspopup="dialog" title="Журнал занятий" disabled={pending} onClick={onJournal}><PixelIcon name="telegram" size={36} alt="" /></button>
      <StationSound onSettings={onSettings} />
      <button type="button" className="hub-icon-button" aria-label="Настройки" title="Настройки" onClick={onSettings}><PixelIcon name="settings" size={36} alt="" /></button>
    </div>
  </header>;
}
