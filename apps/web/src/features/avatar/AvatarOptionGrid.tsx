import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import type { AvatarProfile, EquipmentResponse, RewardsResponse } from '../../api';
import { PixelScrollArea } from '../ui/PixelScrollArea';
import { AvatarPreview } from './AvatarPreview';
import {
  characterFor, type AvatarSlot, EQUIPMENT_SLOTS, INVENTORY_CATEGORIES, INVENTORY_ITEMS, OPTIONS,
  type EquipmentSlot, type InventoryCategory, type InventoryItem,
} from './avatarOptions';

interface AvatarOptionGridProps {
  avatar: AvatarProfile;
  selectedId: string;
  category: InventoryCategory;
  slotFilter?: EquipmentSlot;
  query: string;
  equippedOnly: boolean;
  tools?: EquipmentResponse['tools'];
  rewards?: RewardsResponse | null;
  rewardsLoading?: boolean;
  rewardsError?: string;
  onOpenRewards?: () => void;
  onReloadRewards?: () => void;
  onSelect: (item: InventoryItem) => void;
  onCategoryChange: (category: InventoryCategory) => void;
  onQueryChange: (query: string) => void;
  onEquippedOnlyChange: (value: boolean) => void;
  onEquip: (slot: EquipmentSlot, id: string) => void;
}

// The first shelf groups observation tools, badges and field gear. Display
// order does not change the slot contract or keyboard order inside the grid.
const SHELVES: EquipmentSlot[] = ['heldItem', 'badge', 'backpack', 'companion', 'top', 'headwear', 'bottom', 'footwear'];
const CATALOGUE = SHELVES.flatMap(slot => INVENTORY_ITEMS.filter(item => item.slot === slot));

export function AvatarOptionGrid({ avatar, selectedId, category, slotFilter, query, equippedOnly, tools, rewards, rewardsLoading, rewardsError, onOpenRewards, onReloadRewards, onSelect, onCategoryChange, onQueryChange, onEquippedOnlyChange, onEquip }: AvatarOptionGridProps) {
  const searchInput = useRef<HTMLInputElement>(null);
  const selectedCard = useRef<HTMLButtonElement>(null);
  const catalogViewport = useRef<HTMLDivElement>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase('ru');
  const items = CATALOGUE.filter((item) =>
    (!slotFilter || slotFilter === item.slot) &&
    (category === 'all' || item.category === category) &&
    (!equippedOnly || avatar[item.slot] === item.id) &&
    (!normalizedQuery || `${item.name} ${item.desc}`.toLocaleLowerCase('ru').includes(normalizedQuery)),
  );
  const selected = items.find((item) => item.id === selectedId) ?? items[0] ?? INVENTORY_ITEMS[0];
  const slot = EQUIPMENT_SLOTS.find((entry) => entry.id === selected.slot)!;
  const equipped = avatar[selected.slot] === selected.id;
  const equipLabel = selected.slot === 'companion' ? 'Позвать спутника' : selected.slot === 'heldItem' ? 'Взять в руки' : selected.slot === 'badge' ? 'Прикрепить' : 'Надеть';
  const removeLabel = selected.slot === 'companion' ? 'Оставить на станции' : selected.slot === 'heldItem' ? 'Убрать из рук' : 'Снять';
  const selectedTool = tools?.find((tool) => tool.id === selected.id);
  const selectedReward = selected.rewardId ? rewards?.catalog.find(reward => reward.id === selected.rewardId) : undefined;
  const locked = Boolean(selected.rewardId && selectedReward?.status !== 'earned');
  const filterLabel = EQUIPMENT_SLOTS.find(entry => entry.id === slotFilter)?.label;

  // Presets and slots can select items below the fold. Scroll only the catalogue,
  // keeping the fitting room, tabs and save actions in their current position.
  useLayoutEffect(() => {
    const node = selectedCard.current, viewport = catalogViewport.current;
    if (!node || !viewport || !viewport.clientHeight) return;
    const dy = node.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    const inset = parseFloat(getComputedStyle(node.parentElement!).paddingTop) || 0;
    if (dy < inset || dy + node.offsetHeight + inset > viewport.clientHeight) {
      // Keep complete rows visible even when the viewport fits an even number.
      viewport.scrollTop += dy - (dy < inset ? inset : viewport.clientHeight - node.offsetHeight - inset);
    }
  }, [selected.id, category, slotFilter, query, equippedOnly]);

  function moveSelection(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const card = event.currentTarget;
    const cards = Array.from(card.parentElement!.querySelectorAll<HTMLButtonElement>('[data-inventory-id]'));
    // Count the rendered first row so a resize or a newly visible scrollbar
    // cannot make the up/down keys point to the neighbouring column.
    const columns = cards.filter(node => node.offsetTop === cards[0].offsetTop).length;
    const index = cards.indexOf(card);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1
      : index + (event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' ? -columns : columns);
    event.preventDefault();
    if (!items[next] || next === index) return;
    onSelect(items[next]);
    cards[next].focus({ preventScroll: true });
    cards[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  return (
    <div className="inventory-catalog-layout">
      <section className="inventory-catalog" aria-label="Каталог вещей">
        <div className="inventory-category-bar" aria-label="Категории вещей">
          {INVENTORY_CATEGORIES.map((entry) => (
            <button key={entry.id} type="button" className={`inventory-category ${category === entry.id ? 'is-active' : ''}`} aria-pressed={category === entry.id} onClick={() => onCategoryChange(entry.id)}>
              {entry.label}<span>{INVENTORY_ITEMS.filter((item) => entry.id === 'all' || entry.id === item.category).length}</span>
            </button>
          ))}
        </div>
        <div className="inventory-filter-bar">
          <label className="inventory-search">
            <span>Найти предмет</span>
            <input ref={searchInput} type="search" value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Название или описание" autoComplete="off" />
          </label>
          <label className="inventory-equipped-filter"><input type="checkbox" checked={equippedOnly} onChange={(event) => onEquippedOnlyChange(event.target.checked)} />На персонаже</label>
        </div>
        <p className="inventory-result-count" aria-live="polite">{filterLabel ?? 'Предметы'} · {items.length} из {INVENTORY_ITEMS.length}
          {filterLabel && <button type="button" onClick={() => { onCategoryChange(category); searchInput.current?.focus(); }}>Вся категория</button>}
        </p>
        {rewardsError && <div className="equipment-inline-error" role="alert"><span>Не удалось проверить награды. Базовые вещи доступны.</span>{onReloadRewards && <button type="button" className="inventory-button" onClick={onReloadRewards} disabled={rewardsLoading}>Повторить</button>}</div>}
        <PixelScrollArea label="Каталог вещей" className="inventory-item-scroll" viewportRef={catalogViewport} viewportClassName="inventory-item-viewport" contentClassName="inventory-item-grid" key={`${category}:${slotFilter}:${query}:${equippedOnly}`}>
          {items.map((item) => {
            const isEquipped = avatar[item.slot] === item.id;
            const isSelected = selected.id === item.id;
            const tool = tools?.find((entry) => entry.id === item.id);
            const itemLocked = Boolean(item.rewardId && rewards?.catalog.find(reward => reward.id === item.rewardId)?.status !== 'earned');
            return (
              <button key={item.id} ref={isSelected ? selectedCard : undefined} type="button" className={`inventory-item ${isSelected ? 'is-selected' : ''} ${isEquipped ? 'is-equipped' : ''} ${itemLocked ? 'is-reward-locked' : ''}`} data-inventory-id={item.id} data-shelf={item.category} data-reward-locked={itemLocked ? 'true' : undefined} aria-pressed={isSelected} aria-label={`${item.name}${itemLocked ? ', награда не получена' : isEquipped ? ', на персонаже' : ''}. Открыть описание`} onClick={() => onSelect(item)}
                tabIndex={isSelected ? 0 : -1} onKeyDown={moveSelection}>
                <span className="inventory-item__art">{item.image ? <img src={item.image} alt="" width={128} height={128} loading="lazy" decoding="async" /> : <span className="inventory-art-token" aria-hidden="true">{item.iconLabel}</span>}</span>
                <span className="inventory-item__name">{item.name}</span>
                <span className="inventory-item__state">{itemLocked ? 'Награда · закрыто' : isEquipped ? '✓ На персонаже' : item.rewardId ? '✓ Награда получена' : EQUIPMENT_SLOTS.find((entry) => entry.id === item.slot)?.label}</span>
                {tool && !itemLocked && <span className="inventory-item__effect">{tool.effects.reference > 0 ? `+${tool.effects.reference} справка` : `+${tool.effects.retry} повтор`}</span>}
              </button>
            );
          })}
        </PixelScrollArea>
        {items.length === 0 && <div className="inventory-empty" role="status"><p>Таких предметов в наборе нет.</p><button type="button" className="inventory-button" onClick={() => { onQueryChange(''); onCategoryChange('all'); onEquippedOnlyChange(false); searchInput.current?.focus(); }}>Сбросить фильтры</button></div>}
      </section>
      {items.length > 0 && <aside className={`inventory-detail${locked ? ' is-reward-locked' : ''}`} aria-labelledby="inventory-item-title">
        <span className="inventory-eyebrow">{slot.label}</span>
        <div className="inventory-detail__art">{selected.image ? <img src={selected.image} alt="" width={128} height={128} decoding="async" /> : <span className="inventory-art-token" aria-hidden="true">{selected.iconLabel}</span>}</div>
        <h2 id="inventory-item-title">{selected.name}</h2>
        <p>{selected.desc}</p>
        {selected.rewardId && <div className="inventory-reward-condition"><strong>{locked ? 'Как получить' : 'Награда получена'}</strong><p>{selectedReward?.condition ?? (rewardsLoading ? 'Проверяем условия награды…' : 'Откройте коллекцию, чтобы проверить условия получения.')}</p>{selectedReward?.status === 'unavailable' && <p>Задание ещё не открыто.</p>}</div>}
        {selectedTool && !locked && <div className="inventory-tool-effect"><strong>{selectedTool.effectDescription}</strong><p>Сохраните образ до начала смены.</p></div>}
        <dl className="inventory-item-facts"><div><dt>Набор</dt><dd>{selected.rewardId ? 'Награды' : 'Базовый'}</dd></div><div><dt>Слот</dt><dd>{slot.label}</dd></div><div><dt>Статус</dt><dd>{locked ? 'Ещё не получено' : equipped ? 'На персонаже' : 'В инвентаре'}</dd></div></dl>
        <div className="inventory-detail__actions">
          <button type="button" className="inventory-button inventory-button--primary" disabled={equipped || locked} onClick={() => { selectedCard.current?.focus(); onEquip(selected.slot, selected.id); }}>{locked ? 'Награда не получена' : equipped ? 'На персонаже' : equipLabel}</button>
          {selected.rewardId && onOpenRewards && <button type="button" className="inventory-button" onClick={onOpenRewards}>Открыть награды</button>}
          {equipped && slot.empty && <button type="button" className="inventory-button" onClick={() => { (equippedOnly ? searchInput.current : selectedCard.current)?.focus(); onEquip(selected.slot, slot.empty!); }}>{removeLabel}</button>}
        </div>
        <p className="inventory-detail__note">{selected.slot === 'heldItem' ? 'Заряды действуют только в учебной смене. Помощь отмечается в результате.' : selected.slot === 'badge' ? 'Декоративный значок. Учебные усиления находятся во вкладке «Знаки отличия».' : 'Меняет внешний вид. Базовые вещи доступны сразу.'}</p>
      </aside>}
    </div>
  );
}

export function AvatarAppearance({ avatar, onSelect, showFace, onShowFace, onSuggest }: { avatar: AvatarProfile; onSelect: (slot: AvatarSlot, id: string) => void; showFace: boolean; onShowFace: () => void; onSuggest: () => void }) {
  return (
    <div className="inventory-appearance">
      {([['skinTone', 'Тон кожи'], ['hairColor', 'Цвет волос'], ['hair', 'Причёска']] as const).map(([slot, label]) => (
        <section className={`inventory-appearance-section inventory-appearance-section--${slot}`} key={slot} aria-labelledby={`appearance-${slot}`}>
          <div className="inventory-appearance-section__heading">
            <h2 id={`appearance-${slot}`}>{label}</h2>
            {slot !== 'hair' && <AvatarPreview avatar={{ ...avatar, headwear: 'headwear.none', companion: 'companion.none' }} hairstyleThumbnail />}
          </div>
          <div className="inventory-appearance-options">
            {OPTIONS[slot].map((item) => (
              <button type="button" key={item.id} className={`inventory-appearance-option ${avatar[slot] === item.id ? 'is-selected' : ''}`} aria-pressed={avatar[slot] === item.id} onClick={() => onSelect(slot, item.id)}>
                {item.color ? <span className="inventory-swatch" style={{ backgroundColor: item.color }} /> : <AvatarPreview avatar={{ ...avatar, characterId: characterFor(avatar).id, hair: item.id, headwear: 'headwear.none', companion: 'companion.none' }} hairstyleThumbnail />}
                <span>{item.name}</span>
                {avatar[slot] === item.id && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
        </section>
      ))}
      <div className="inventory-appearance-tools">
        <button type="button" className="inventory-button inventory-suggest" onClick={onSuggest}>Случайная внешность</button>
        {avatar.headwear !== 'headwear.none' && <button type="button" className="inventory-button inventory-headwear-toggle" aria-pressed={showFace} onClick={onShowFace}>
          {showFace ? 'Вернуть головной убор' : 'Скрыть головной убор'}
        </button>}
      </div>
    </div>
  );
}
