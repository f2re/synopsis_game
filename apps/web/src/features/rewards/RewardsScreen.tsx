import { useLayoutEffect, useState } from 'react';
import type { RewardView, SessionUser } from '../../api';
import { SavedAvatarPortrait } from '../avatar/SavedAvatarPortrait';
import { WorkroomBackdrop } from '../shift/WorkroomBackdrop';
import { PixelScrollArea } from '../ui/PixelScrollArea';
import { useRewards } from './useRewards';
import { RewardArt } from './RewardArt';
import { CareerTrack, useCareerLayout } from './CareerTrack';
import './rewards.css';

interface RewardsScreenProps {
  user: SessionUser;
  onBack: () => void;
  backLabel?: string;
  onNavigate: (path: string) => void;
}

const FILTERS = [{ id: 'all', title: 'Все' }, { id: 'earned', title: 'Полученные' }, { id: 'locked', title: 'Закрытые' }] as const;

function earnedDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
}

export function RewardCard({ reward, onNavigate, goal }: { reward: RewardView; goal?: boolean; onNavigate: (path: string) => void }) {
  const earned = reward.status === 'earned';
  const available = reward.status !== 'unavailable';
  const current = Math.max(0, Math.min(reward.progress.current, reward.progress.target));
  const date = reward.earnedAt ? earnedDate(reward.earnedAt) : '';
  return <article className={`reward-card reward-card--${reward.status}`} data-goal={goal} data-reward-id={reward.id} data-reward-status={reward.status} aria-labelledby={`reward-${reward.id}`}>
    <div className="reward-card__top">
      <div className="reward-card__art" aria-hidden="true"><RewardArt reward={reward} /></div>
      <span className="reward-card__state">{earned ? '✓ Получено' : available ? 'Ещё не получено' : 'Следующая глава'}</span>
    </div>
    <h2 id={`reward-${reward.id}`} tabIndex={-1}>{reward.title}</h2>
    <p className="reward-card__description">{reward.description}</p>
    <div className="reward-card__condition"><span>{earned ? 'За что получено' : 'Как получить'}</span><p>{reward.condition}</p></div>
    {available && !earned && <div className="reward-card__progress"><span>Прогресс <strong>{current} / {reward.progress.target}</strong></span><progress value={current} max={Math.max(1, reward.progress.target)} aria-label={`${reward.title}: ${current} из ${reward.progress.target}`} /></div>}
    {!available && <p className="reward-card__future">Задание ещё не открыто</p>}
    {earned && date && <p className="reward-card__date">Получено {date}</p>}
    {reward.action && available && <button type="button" className="rewards-button reward-card__action" onClick={() => onNavigate(reward.action!.href)}>{reward.action.label}<span aria-hidden="true"> →</span></button>}
  </article>;
}

export function RewardsScreen({ user, onBack, backLabel = 'На станцию', onNavigate }: RewardsScreenProps) {
  const { data, loading, error, reload } = useRewards(user.id);
  const career = useCareerLayout() && !user.roles.includes('display');
  const [filter, setFilter] = useState<typeof FILTERS[number]['id']>('all');
  const [current, setCurrent] = useState<string>();
  const [focusReward, setFocusReward] = useState<string | null>(null);
  const target = data?.catalog.filter(item => item.status === 'locked' && item.action && item.progress.target > 0)
    .sort((a, b) => b.progress.current / b.progress.target - a.progress.current / a.progress.target)[0];
  useLayoutEffect(() => {
    if (!focusReward) return;
    const label = document.getElementById('reward-' + focusReward);
    label?.closest('article')?.scrollIntoView({ block: career ? 'start' : 'nearest' });
    label?.focus({ preventScroll: true });
    setFocusReward(null);
  }, [career, focusReward]);
  // Detail rows scale with the desktop viewport. Preserve the selected card
  // when the window changes size, without moving focus away from the route.
  useLayoutEffect(() => {
    if (!career || !current) return;
    const align = () => document.getElementById('reward-' + current)?.closest('article')?.scrollIntoView({ block: 'start' });
    window.addEventListener('resize', align);
    return () => window.removeEventListener('resize', align);
  }, [career, current]);
  const visible = data?.catalog.filter(reward => filter === 'all' || (filter === 'earned' ? reward.status === 'earned' : reward.status !== 'earned')) ?? [];
  const inventory = <button type="button" className="rewards-button rewards-inventory" onClick={() => onNavigate('/profile/avatar')}>Персонаж и инвентарь →</button>;
  return <main className="workroom-screen rewards-screen" data-career={career} aria-labelledby="rewards-title">
    {career ? <div className="rewards-panorama" aria-hidden="true" /> : <WorkroomBackdrop room="synoptic" />}
    {career && target && <aside className="rewards-goal" aria-label="Ближайшая награда">
      <div>
        <p>Ближайшая награда</p>
        <strong>{target.title}</strong>
        <div className="rewards-goal__progress">
          <progress aria-label={target.title} max={target.progress.target} value={target.progress.current} />
          <span>{target.progress.current} / {target.progress.target}</span>
        </div>
        <button type="button" className="rewards-button" onClick={() => {
          setCurrent(target.id);
          setFilter('all');
          setFocusReward(target.id);
        }}>Посмотреть условие →</button>
      </div>
    </aside>}
    {career && data && !target && <aside className="rewards-goal"><strong>Все доступные награды получены</strong>
      <p>Выберите знак или спутника в инвентаре.</p></aside>}
    {career && <CareerTrack key={user.id} open={stage => onNavigate(stage ? '/course?stage=' + encodeURIComponent(stage) : '/course')} />}
    <div className="rewards-room-caption" aria-hidden="true"><span>26063 · комната дежурного</span><p>Каждая вещь<br />хранит свою историю.</p></div>
    <section className="rewards-cabinet">
      <header className="rewards-header">
        <div className="rewards-header__account"><SavedAvatarPortrait portrait={user.avatarPortrait} size={40} /><span>{user.displayName}<small>Личная коллекция станции</small></span></div>
        <button type="button" className="rewards-button" onClick={onBack}>← {backLabel}</button>
        <div className="rewards-heading"><h1 id="rewards-title">Награды</h1><p>{data ? <><strong>{data.earnedCount}</strong> из {data.total} получено</> : loading ? 'Открываем вашу коллекцию…' : 'Коллекция не загружена'}</p></div>
        <p className="rewards-intro">Выполняйте задания — силуэты станут вашими наградами.</p>
        <div className="rewards-filters" aria-label="Показать награды">{FILTERS.map(item => <button type="button" key={item.id} className="rewards-filter" aria-pressed={filter === item.id} onClick={() => { if (filter !== item.id) setCurrent(undefined); setFilter(item.id); }}>{item.title}</button>)}</div>
        {career && inventory}
      </header>
      {career && visible.length > 0 && <nav className="rewards-tape" aria-label="Перейти к награде">
        {visible.map(reward => <button type="button" key={reward.id}
          title={reward.title} aria-label={reward.title + (reward.status === 'earned' ? ' · получено'
            : reward.status === 'unavailable' ? ' · следующая глава' : ' · не получено')}
          data-status={reward.status} data-goal={target?.id === reward.id}
          aria-current={(current ?? visible[0].id) === reward.id}
          onClick={() => setFocusReward(reward.id)}>
          <RewardArt reward={reward} size={64} />
          <small aria-hidden="true">{reward.title}</small>
          <span aria-hidden="true">{reward.status === 'earned' ? '✓' : reward.status === 'unavailable'
            ? <svg className="rewards-tape__lock" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" shapeRendering="crispEdges">
              <path fillRule="evenodd" d="M5 1h6v2h1v4h2v8H2V7h2V3h1zM6 3v4h4V3zM7 9v4h2V9z" />
            </svg> : reward.progress.current + ' / ' + reward.progress.target}</span>
        </button>)}
      </nav>}
      <PixelScrollArea label="Коллекция наград" className="rewards-scroll" viewportClassName="rewards-viewport" key={filter}
        onScrollCapture={career ? event => {
          const view = event.target as HTMLElement;
          const middle = view.getBoundingClientRect().top + view.clientHeight / 2;
          const card = Array.from(view.querySelectorAll<HTMLElement>('.reward-card')).find(item => item.getBoundingClientRect().bottom >= middle);
          if (card) setCurrent(card.dataset.rewardId);
        } : undefined}>
        {error && <div className="rewards-message" role="alert"><h2>Не удалось обновить коллекцию</h2><p>{error}</p><button type="button" className="rewards-button" onClick={reload} disabled={loading}>Повторить загрузку</button></div>}
        {loading && !data && <div className="rewards-message" role="status" aria-busy="true"><h2>Проверяем ваши достижения…</h2><p>Загружаем награды и условия их получения.</p></div>}
        {data && <><div className="rewards-grid" aria-busy={loading}>{visible.map(reward => <RewardCard key={reward.id} reward={reward} goal={target?.id === reward.id} onNavigate={onNavigate} />)}</div>
          {visible.length === 0 && <div className="rewards-message" role="status"><h2>{filter === 'earned' ? 'Первая награда впереди' : 'Все награды этой коллекции получены'}</h2><p>{filter === 'earned' ? 'Начните с первого бланка. Условия каждого достижения видны во вкладке «Все».' : 'Полученные вещи остаются в вашем профиле.'}</p><button type="button" className="rewards-button" onClick={() => { setFilter('all'); setCurrent(undefined); }}>Показать все награды</button></div>}
          <p className="rewards-footnote">Награды сохраняются автоматически. Выберите инструмент, знак или спутника в инвентаре.</p></>}
      </PixelScrollArea>
      {!career && <footer className="rewards-footer"><span>{loading && data ? 'Обновляем коллекцию…' : 'Достижения вашей станции'}</span>{inventory}</footer>}
    </section>
  </main>;
}
