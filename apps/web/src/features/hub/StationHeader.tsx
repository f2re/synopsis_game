import { useEffect, useState } from 'react';
import type { SessionUser } from '../../api';
import { GAME_CALLSIGN, GAME_MARK, GAME_TITLE } from '../../brand';
import { SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { PixelIcon } from '../ui/PixelIcon';
import { HubIcon } from './HubIcon';

interface HeaderProps {
  user: SessionUser | null;
  pending: boolean;
  onProfile: () => void;
  onLogin: () => void;
  onJournal: () => void;
  onRewards?: () => void;
  onHelp: () => void;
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

export function StationHeader({ onHelp, user, pending, onProfile, onLogin, onJournal, onRewards, onSettings }: HeaderProps) {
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
      <button type="button" className="hub-icon-button hub-dock__guide" aria-label="Помощь" title="Помощь" onClick={onHelp}><PixelIcon name="help" size={36} alt="" /></button>
      {onRewards && <button type="button" className="hub-icon-button hub-rewards-button" aria-label="Награды" title="Награды" disabled={pending} onClick={onRewards}><PixelIcon name="trophy-star" size={36} alt="" /></button>}
      <button type="button" className="hub-icon-button" aria-label="Журнал занятий" aria-haspopup="dialog" title="Журнал занятий" disabled={pending} onClick={onJournal}><PixelIcon name="telegram" size={36} alt="" /></button>
      <button type="button" className="hub-icon-button" aria-label="Настройки" title="Настройки" onClick={onSettings}><PixelIcon name="settings" size={36} alt="" /></button>
    </div>
  </header>;
}
