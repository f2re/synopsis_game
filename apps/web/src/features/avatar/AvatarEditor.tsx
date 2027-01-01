import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { worldAudio } from '@synopsis/world-engine';
import { api, type AvatarProfile, type AvatarPortrait, type EquipmentResponse, type SessionUser } from '../../api';
import { LiveHero } from './LiveHero';
import { AvatarPreview, type AvatarDirection } from './AvatarPreview';
import { isSavedAvatarPortrait, SavedAvatarPortrait } from './SavedAvatarPortrait';
import { AvatarAppearance, AvatarOptionGrid } from './AvatarOptionGrid';
import { EQUIPMENT_SLOTS, INVENTORY_ITEMS, OPTIONS, STYLE_PRESETS, wardrobeIcon, type EquipmentSlot, type InventoryCategory, type InventoryItem } from './avatarOptions';
import { readHubPreferences } from '../hub/hubPreferences';
import { keepTabInDialog } from '../ui/modalFocus';
import { PixelScrollArea } from '../ui/PixelScrollArea';
import { EquipmentBadges, EquipmentSummary } from './EquipmentBadges';
import { useRewards } from '../rewards/useRewards';
import { avatarDraftConflicts, avatarDraftStorage, clearAvatarDraft, mergeAvatarDraft, readAvatarDraft, sameAvatar, writeAvatarDraft, type AvatarDraft } from './avatarDraft';
import './inventory.css';

// Each character is just an appearance. Switching between them preserves
// equipment, including earned items, and uses the existing save/draft format.
const CHARACTERS = [
  { name: 'Саша', hair: 'hair.wave', hairColor: 'haircolor.brown', skinTone: 'skin.light' },
  { name: 'Варя', hair: 'hair.long', hairColor: 'haircolor.auburn', skinTone: 'skin.warm' },
  { name: 'Миша', hair: 'hair.short', hairColor: 'haircolor.black', skinTone: 'skin.medium' },
  { name: 'Лера', hair: 'hair.bob', hairColor: 'haircolor.blond', skinTone: 'skin.light' },
  { name: 'Женя', hair: 'hair.curl', hairColor: 'haircolor.brown', skinTone: 'skin.deep' },
] as const;

interface AvatarEditorProps {
  user: SessionUser;
  onSaved: (user: SessionUser) => void;
  onBack: () => void;
  onOpenRewards?: () => void;
  onContinueToLevel?: () => void;
  continueLabel?: string;
  backLabel?: string;
  initialSection?: 'inventory' | 'badges' | 'appearance';
}

type Notice = { kind: 'success' | 'error' | 'info'; text: string } | null;
type SaveDestination = 'stay' | 'back' | 'level';
const DIRECTIONS: AvatarDirection[] = ['down', 'left', 'up', 'right'];
const DIRECTION_LABELS: Record<AvatarDirection, string> = { down: 'Спереди', left: 'Слева', up: 'Сзади', right: 'Справа' };
const SECTIONS = ['inventory', 'badges', 'appearance'] as const;

export function AvatarEditor({ user, onSaved, onBack, onOpenRewards, onContinueToLevel, continueLabel = 'К первому уровню', backLabel = 'На станцию', initialSection }: AvatarEditorProps) {
  const rewards = useRewards(user.id);
  const [avatar, setAvatar] = useState<AvatarProfile>({ ...user.avatar });
  const [savedAvatar, setSavedAvatar] = useState<AvatarProfile>({ ...user.avatar });
  const [savedPortrait, setSavedPortrait] = useState<AvatarPortrait | undefined>(user.avatarPortrait);
  const [section, setSection] = useState<typeof SECTIONS[number]>(initialSection ?? (isSavedAvatarPortrait(user.avatarPortrait) ? 'inventory' : 'appearance'));
  const [category, setCategory] = useState<InventoryCategory>('all');
  const [slotFilter, setSlotFilter] = useState<EquipmentSlot>();
  const [query, setQuery] = useState('');
  const [equippedOnly, setEquippedOnly] = useState(false);
  const [selectedId, setSelectedId] = useState(user.avatar.heldItem !== 'held.none' ? user.avatar.heldItem : user.avatar.top);
  const [direction, setDirection] = useState<AvatarDirection>('down');
  const [lamp, setLamp] = useState(true);
  const turnStart = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const [showFace, setShowFace] = useState(false);
  const [compare, setCompare] = useState(false);
  const [rigRevision, setRigRevision] = useState<string>();
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [equipment, setEquipment] = useState<EquipmentResponse | null>(null);
  const [equipmentOwner, setEquipmentOwner] = useState('');
  const [equipmentLoading, setEquipmentLoading] = useState(true);
  const [equipmentError, setEquipmentError] = useState('');
  const [selectingBadge, setSelectingBadge] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<AvatarDraft | null>(null);
  const [draftOwner, setDraftOwner] = useState<string | null>(null);
  const [draftStored, setDraftStored] = useState(false);
  const equipmentRequest = useRef(0);
  const avatarRequest = useRef(0);
  const avatarSave = useRef<{ abort: AbortController; timer: number } | null>(null);
  const equipmentPending = useRef<{ abort: AbortController; timer: number } | null>(null);
  const accountId = useRef(user.id);
  accountId.current = user.id;
  const exitDialog = useRef<HTMLDialogElement>(null);
  const leaveDestination = useRef<'back' | 'rewards'>('back');
  const stage = useRef<HTMLDivElement>(null);
  const [smallScreen, setSmallScreen] = useState(false);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const media = matchMedia('(max-width: 760px) and (min-height: 540px)');
    const sync = () => setSmallScreen(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const saveFooter = useRef<HTMLElement>(null);
  const dirty = !sameAvatar(avatar, savedAvatar);
  const portraitSaved = isSavedAvatarPortrait(savedPortrait);
  const portraitOutdated = portraitSaved && Boolean(rigRevision && !savedPortrait.sourceRevision.startsWith(`portrait-v1:${rigRevision}:`));
  const visibleEquipment = equipmentOwner === user.id ? equipment : null;
  const busy = saving || selectingBadge;
  const draftNeedsRewards = Boolean(pendingDraft && EQUIPMENT_SLOTS.some(slot => OPTIONS[slot.id].some(item => item.rewardId && item.id === mergeAvatarDraft(pendingDraft, savedAvatar)[slot.id])));
  const hideHeadwear = section === 'appearance' && showFace && avatar.headwear !== 'headwear.none';
  const previewAvatar = compare ? savedAvatar : hideHeadwear ? { ...avatar, headwear: 'headwear.none' } : avatar;
  const character = CHARACTERS.find(look => look.hair === previewAvatar.hair
    && look.hairColor === previewAvatar.hairColor && look.skinTone === previewAvatar.skinTone);
  const saveRequired = dirty || !portraitSaved || portraitOutdated;

  useEffect(() => {
    // A route may select another tab without discarding an unsaved fitting.
    if (initialSection) setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    if (notice?.kind === 'error') saveFooter.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [notice]);

  useEffect(() => {
    setAvatar({ ...user.avatar });
    setSavedAvatar({ ...user.avatar });
    setSavedPortrait(user.avatarPortrait);
    setSelectedId(user.avatar.heldItem !== 'held.none' ? user.avatar.heldItem : user.avatar.top);
    setQuery(''); setEquippedOnly(false);
    setSlotFilter(undefined); setCategory('all'); setSection(initialSection ?? (isSavedAvatarPortrait(user.avatarPortrait) ? 'inventory' : 'appearance'));
    setConfirmExit(false);
    setSaving(false); setDirection('down'); setShowFace(false); setCompare(false);
    const draft = readAvatarDraft(avatarDraftStorage(), user.id);
    setPendingDraft(draft && !sameAvatar(mergeAvatarDraft(draft, user.avatar), user.avatar) ? draft : null);
    setDraftOwner(user.id); setDraftStored(false);
    setNotice(null);
    // A different account must never inherit an unsaved outfit from the previous one.
    return () => {
      avatarRequest.current += 1;
      if (avatarSave.current) { window.clearTimeout(avatarSave.current.timer); avatarSave.current.abort.abort(); avatarSave.current = null; }
    };
  }, [user.id]);

  useEffect(() => {
    setEquipment(null); setEquipmentOwner(''); setSelectingBadge(false);
    void loadEquipment();
    return () => {
      equipmentRequest.current += 1;
      if (equipmentPending.current) { window.clearTimeout(equipmentPending.current.timer); equipmentPending.current.abort.abort(); equipmentPending.current = null; }
    };
  }, [user.id]);

  useEffect(() => {
    // Wait for account initialization and an explicit recovery decision. This
    // prevents a pristine mount from erasing an existing draft, or another account.
    if (draftOwner !== user.id || pendingDraft) return;
    const written = writeAvatarDraft(avatarDraftStorage(), user.id, savedAvatar, avatar);
    setDraftStored(dirty && written);
  }, [avatar, savedAvatar, user.id, draftOwner, pendingDraft, dirty]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    const dialog = exitDialog.current;
    if (!confirmExit || !dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [confirmExit]);

  function playClick() {
    if (!readHubPreferences().soundEnabled) return;
    try { worldAudio.play('audio.ui.click-soft'); } catch { /* Optional audio never blocks equipment. */ }
  }

  async function loadEquipment() {
    const requestId = ++equipmentRequest.current;
    const owner = user.id;
    const pending = beginEquipmentRequest();
    setEquipmentLoading(true); setEquipmentError('');
    try {
      const result = await api.equipment(pending.abort.signal);
      if (requestId !== equipmentRequest.current || accountId.current !== owner) return;
      setEquipment(result); setEquipmentOwner(owner);
    } catch (reason) {
      if (requestId !== equipmentRequest.current || accountId.current !== owner) return;
      setEquipmentError(pending.abort.signal.aborted ? 'Сервер не ответил вовремя. Повторите загрузку знаков.' : reason instanceof Error ? reason.message : 'Не удалось загрузить знаки отличия.');
    } finally {
      finishEquipmentRequest(pending);
      if (requestId === equipmentRequest.current && accountId.current === owner) setEquipmentLoading(false);
    }
  }

  function beginEquipmentRequest() {
    if (equipmentPending.current) { window.clearTimeout(equipmentPending.current.timer); equipmentPending.current.abort.abort(); }
    const pending = { abort: new AbortController(), timer: 0 };
    pending.timer = window.setTimeout(() => pending.abort.abort(), 8_000);
    equipmentPending.current = pending;
    return pending;
  }

  function finishEquipmentRequest(pending: { abort: AbortController; timer: number }) {
    window.clearTimeout(pending.timer);
    if (equipmentPending.current === pending) equipmentPending.current = null;
  }

  async function selectBadge(badgeId: string | null) {
    if (busy || equipmentLoading || equipmentPending.current) return;
    const owner = user.id;
    const requestId = ++equipmentRequest.current;
    const pending = beginEquipmentRequest();
    setSelectingBadge(true); setEquipmentError(''); setNotice(null);
    try {
      const result = await api.selectEquipmentBadge(badgeId, pending.abort.signal);
      if (requestId !== equipmentRequest.current || accountId.current !== owner) return;
      setEquipment(result); setEquipmentOwner(owner);
      setNotice({ kind: 'success', text: badgeId ? 'Учебный знак выбран. Его эффект будет доступен в новой смене.' : 'Учебный знак снят. Текущая смена сохраняет прежние заряды.' });
      playClick();
    } catch (reason) {
      if (requestId !== equipmentRequest.current || accountId.current !== owner) return;
      setEquipmentError(pending.abort.signal.aborted ? 'Сервер не подтвердил выбор знака вовремя. Обновите список, чтобы проверить сохранённый выбор.' : reason instanceof Error ? reason.message : 'Не удалось выбрать знак. Повторите действие.');
    } finally {
      finishEquipmentRequest(pending);
      if (requestId === equipmentRequest.current && accountId.current === owner) setSelectingBadge(false);
    }
  }

  function openBadges() {
    setSection('badges');
    window.requestAnimationFrame(() => document.getElementById('badges-tab')?.focus());
  }

  function openSection(next: typeof SECTIONS[number]) {
    setSection(next);
  }

  function tryOutfit(next: AvatarProfile) {
    setAvatar(next);
    setSlotFilter(undefined); setCategory('all'); setQuery(''); setEquippedOnly(false);
    setDirection('down');
    setShowFace(false);
    setCompare(false);
    setSelectedId(next.heldItem !== 'held.none' ? next.heldItem : next.top);
    setNotice(null);
    playClick();
  }

  function chooseCharacter({ hair, hairColor, skinTone }: typeof CHARACTERS[number]) {
    setAvatar(current => ({ ...current, hair, hairColor, skinTone }));
    setDirection('down');
    setCompare(false);
    setShowFace(false);
    setNotice(null);
    playClick();
  }

  function suggestLook() {
    // Only appearance changes. No reward, clothing or tool can be granted here.
    const next = { ...avatar };
    for (const slot of ['hair', 'hairColor', 'skinTone'] as const) {
      const choices = OPTIONS[slot].filter(option => option.id !== avatar[slot]);
      next[slot] = choices[Math.floor(Math.random() * choices.length)].id;
    }
    setAvatar(next);
    setCompare(false);
    setShowFace(true);
    setDirection('down');
    setNotice(null);
    playClick();
  }

  function updateOption(slot: keyof AvatarProfile, value: string) {
    const option = OPTIONS[slot].find(item => item.id === value);
    if (option?.rewardId && rewards.data?.catalog.find(reward => reward.id === option.rewardId)?.status !== 'earned') return;
    setCompare(false);
    setAvatar((current) => ({ ...current, [slot]: value }));
    if (slot === 'skinTone' || slot === 'hairColor' || slot === 'hair') {
      setShowFace(true);
      setDirection('down');
    } else if (slot === 'backpack' && value !== 'backpack.none') {
      setDirection('up');
    } else if (slot === 'headwear' || slot === 'badge' || slot === 'companion' || slot === 'heldItem') {
      setDirection('down');
    }
    setNotice(null);
    playClick();
  }

  function selectItem(item: InventoryItem) { setSelectedId(item.id); playClick(); }

  function focusSlot(slotId: typeof EQUIPMENT_SLOTS[number]['id']) {
    const slot = EQUIPMENT_SLOTS.find((entry) => entry.id === slotId)!;
    const selected = INVENTORY_ITEMS.find((item) => item.id === avatar[slotId]) ?? INVENTORY_ITEMS.find((item) => item.slot === slotId)!;
    setCompare(false); setSection('inventory'); setSlotFilter(slotId); setCategory(slot.category); setQuery(''); setEquippedOnly(false); setSelectedId(selected.id);
    window.requestAnimationFrame(() => document.getElementById('inventory-tab')?.focus());
  }

  function beginTurn(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || busy || pendingDraft) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    turnStart.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function finishTurn(event: PointerEvent<HTMLDivElement>) {
    const from = turnStart.current;
    if (event.pointerId !== from?.pointer) return;
    turnStart.current = null;
    const dx = event.clientX - from.x;
    if (busy || pendingDraft || Math.abs(dx) < Math.max(36, Math.abs(event.clientY - from.y))) return;
    setDirection(current => DIRECTIONS[(DIRECTIONS.indexOf(current) + (dx < 0 ? 1 : 3)) % 4]);
  }

  function handlePreviewKeys(event: KeyboardEvent<HTMLDivElement>) {
    // Rotation belongs to the fitting preview; native form keys keep their behavior elsewhere.
    if (event.altKey || event.ctrlKey || event.metaKey || busy || pendingDraft) return;
    const current = DIRECTIONS.indexOf(direction);
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') { event.preventDefault(); setDirection(DIRECTIONS[(current + 1) % 4]); }
    else if (event.code === 'ArrowRight' || event.code === 'KeyD') { event.preventDefault(); setDirection(DIRECTIONS[(current + 3) % 4]); }
  }

  function handleSectionKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = SECTIONS.indexOf(section);
    const next = event.key === 'Home' ? SECTIONS[0] : event.key === 'End' ? SECTIONS.at(-1)! : SECTIONS[(index + (event.key === 'ArrowRight' ? 1 : -1) + SECTIONS.length) % SECTIONS.length];
    openSection(next);
    event.currentTarget.querySelector<HTMLButtonElement>(`#${next}-tab`)?.focus();
  }

  function completeDestination(destination: SaveDestination) {
    if (destination === 'stay') return;
    setConfirmExit(false);
    if (destination === 'level') onContinueToLevel?.();
    else leaveEditor();
  }

  function leaveEditor() {
    if (leaveDestination.current === 'rewards' && onOpenRewards) onOpenRewards();
    else onBack();
  }

  function requestLeave(destination: 'back' | 'rewards') {
    leaveDestination.current = destination;
    if (dirty) setConfirmExit(true);
    else leaveEditor();
  }

  function restoreDraft() {
    if (!pendingDraft) return;
    const restored = mergeAvatarDraft(pendingDraft, savedAvatar);
    let removed = false;
    for (const slot of EQUIPMENT_SLOTS) {
      const item = OPTIONS[slot.id].find(option => option.id === restored[slot.id]);
      if (item?.rewardId && rewards.data?.catalog.find(reward => reward.id === item.rewardId)?.status !== 'earned') {
        restored[slot.id] = slot.empty ?? savedAvatar[slot.id]; removed = true;
      }
    }
    tryOutfit(restored); setPendingDraft(null);
    setNotice({ kind: 'info', text: removed ? 'Примерка восстановлена. Неполученные награды оставлены в коллекции.' : 'Примерка восстановлена. Сохраните образ, чтобы применить её в профиле.' });
  }

  async function save(destination: SaveDestination = 'stay') {
    if (busy || pendingDraft || avatarSave.current) return;
    if (destination === 'level' && !onContinueToLevel) return;
    if (!saveRequired) { completeDestination(destination); return; }
    const requestId = ++avatarRequest.current;
    const owner = user.id;
    const requestedAvatar = { ...avatar };
    const pending = { abort: new AbortController(), timer: 0 };
    pending.timer = window.setTimeout(() => pending.abort.abort(), 8_000);
    avatarSave.current = pending;
    if (destination === 'stay') saveFooter.current?.focus();
    setCompare(false); setSaving(true); setNotice(null);
    try {
      const updated = await api.updateAvatar(requestedAvatar, pending.abort.signal);
      if (requestId !== avatarRequest.current || accountId.current !== owner) return;
      if (!updated || updated.id !== owner || !updated.avatar || !sameAvatar(updated.avatar, requestedAvatar) || !isSavedAvatarPortrait(updated.avatarPortrait) ||
        (portraitSaved && !sameAvatar(requestedAvatar, savedAvatar) && updated.avatarPortrait.appearanceKey === savedPortrait.appearanceKey)) {
        throw new Error('Сервер не подтвердил сохранение портрета. Изменения остались в примерке; повторите попытку.');
      }
      clearAvatarDraft(avatarDraftStorage(), owner);
      setAvatar({ ...updated.avatar }); setSavedAvatar({ ...updated.avatar });
      setShowFace(false);
      setSavedPortrait(updated.avatarPortrait);
      onSaved(updated);
      if (destination === 'stay') void loadEquipment();
      setNotice({ kind: 'success', text: 'Новый портрет виден на станции и появится в новых сменах и блицах.' });
      completeDestination(destination);
    } catch (reason) {
      if (requestId !== avatarRequest.current || accountId.current !== owner) return;
      setConfirmExit(false);
      const message = reason instanceof Error ? reason.message : '';
      setNotice({ kind: 'error', text: pending.abort.signal.aborted
        ? 'Сервер не подтвердил сохранение вовремя. Примерка осталась в этой вкладке. Проверьте связь и повторите сохранение.'
        : /failed to fetch|networkerror|load failed/i.test(message)
        ? 'Нет связи с сервером. Изменения остались в примерке. Проверьте соединение и сохраните образ ещё раз.'
        : message || 'Не удалось сохранить. Изменения остались в примерке. Попробуйте ещё раз.' });
    } finally {
      window.clearTimeout(pending.timer);
      if (avatarSave.current === pending) avatarSave.current = null;
      if (requestId === avatarRequest.current && accountId.current === owner) setSaving(false);
    }
  }

  // React keys the editor by account in App; this also protects embedded consumers
  // during the render before their identity-reset effect has run.
  if (draftOwner !== null && draftOwner !== user.id) return <main className="inventory-screen" role="status">Открываем персонажа…</main>;

  const worn = EQUIPMENT_SLOTS.filter(slot => avatar[slot.id] !== slot.empty).length;
  const badges = visibleEquipment?.catalog.filter(badge => badge.unlocked).length;
  return (
    <main className="inventory-screen" aria-labelledby="inventory-title" data-lamp={lamp ? 'warm' : 'off'}>
      <div className="inventory-shell">
        <header className="inventory-header">
          <div className="inventory-heading"><SavedAvatarPortrait portrait={savedPortrait} size={40} label={`Сохранённый портрет: ${user.displayName}`} /><div><span className="inventory-eyebrow">26063 · {user.displayName}</span><h1 id="inventory-title">Персонаж и инвентарь</h1></div></div>
          <div className="inventory-counters">
            <div><img src={wardrobeIcon('backpack.field')} width={44} height={44} alt="" />
              <span>На персонаже <b>{worn} / {EQUIPMENT_SLOTS.length}</b><progress value={worn} max={EQUIPMENT_SLOTS.length} aria-label="Занятые места" /></span>
            </div>
            <div><img src={wardrobeIcon('badge.meteo')} width={44} height={44} alt="" />
              <span>Открыто знаков <b>{visibleEquipment ? `${badges} / ${visibleEquipment.catalog.length}` : '—'}</b>
                {visibleEquipment && <progress value={badges} max={Math.max(1, visibleEquipment.catalog.length)} aria-label="Полученные знаки" />}</span>
            </div>
            <div><img src={wardrobeIcon('held.tablet')} width={44} height={44} alt="" />
              <span>Завершено смен <b>{visibleEquipment?.stats.completedShifts ?? '—'}</b></span>
            </div>
          </div>
          <div className="inventory-header-actions">{onOpenRewards && <button type="button" className="inventory-button inventory-rewards-link" disabled={busy} onClick={() => requestLeave('rewards')}>Награды {rewards.data && <span>{rewards.data.earnedCount} / {rewards.data.total}</span>}</button>}<button type="button" className="inventory-button" disabled={busy} onClick={() => requestLeave('back')}>← {backLabel}</button></div>
        </header>

        {onContinueToLevel && <p className="inventory-entry-context">В начатом уровне останется прежний портрет. В новом появится ваш образ.</p>}

        {pendingDraft && <section className="inventory-draft-recovery" aria-labelledby="inventory-draft-title">
          <div><h2 id="inventory-draft-title">Осталась незавершённая примерка</h2><p>Она сохранена в этой вкладке. Восстановите её или оставьте образ из профиля.</p>
            {avatarDraftConflicts(pendingDraft, savedAvatar).length > 0 && <p>Некоторые вещи в профиле уже изменились. При восстановлении в этих слотах будет выбран ваш черновик; остальные сохранённые вещи останутся.</p>}
          </div>
          {draftNeedsRewards && !rewards.data && <div role="status"><p>{rewards.loading ? 'Проверяем награды из сохранённой примерки…' : 'Чтобы восстановить наградные вещи, нужно проверить коллекцию.'}</p>{rewards.error && <button type="button" className="inventory-button" disabled={rewards.loading} onClick={rewards.reload}>Повторить проверку наград</button>}</div>}
          <div className="inventory-draft-recovery__actions">
            <button type="button" className="inventory-button inventory-button--primary" disabled={busy || (draftNeedsRewards && !rewards.data)} onClick={restoreDraft}>Восстановить примерку</button>
            <button type="button" className="inventory-button" disabled={busy} onClick={() => { clearAvatarDraft(avatarDraftStorage(), user.id); setPendingDraft(null); setNotice({ kind: 'info', text: 'Черновик удалён. Оставлен сохранённый образ.' }); }}>Удалить черновик</button>
          </div>
        </section>}

        <fieldset className="inventory-workspace" disabled={busy || Boolean(pendingDraft)} aria-label="Настройка персонажа">
          <aside className="inventory-observer" aria-label="Ваш персонаж">
            <section className="inventory-fitting" aria-labelledby="inventory-fitting-title">
              <div className="inventory-fitting__tools">
                <h2 id="inventory-fitting-title" className="inventory-fitting__label">Примерочная</h2>
                <button type="button" className="inventory-button inventory-lamp" aria-pressed={lamp} title={lamp ? 'Выключить тёплую подсветку' : 'Включить тёплую подсветку'} onClick={() => { setLamp(current => !current); playClick(); }}>
                  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" shapeRendering="crispEdges">
                    <path fill="currentColor" d="M5 3h14v4h2v5h-8v8h5v2H6v-2h5v-8H3V7h2zM5 13h2v5H5z"/>
                    <path fill="#f8ffff" opacity=".68" d="M7 5h2v4H7z"/>
                  </svg><span>Свет</span>
                </button>
                <div className="inventory-characters" role="group" aria-label="Выбор персонажа">
                  {CHARACTERS.map(look => (
                    <button type="button" key={look.name} className="inventory-character"
                      aria-label={`Выбрать персонажа: ${look.name}`} aria-pressed={character === look}
                      onClick={() => chooseCharacter(look)} title={look.name}>
                      <AvatarPreview avatar={{ ...avatar, hair: look.hair, hairColor: look.hairColor, skinTone: look.skinTone,
                        headwear: 'headwear.none', companion: 'companion.none' }} hairstyleThumbnail />
                    </button>
                  ))}
                </div>
                <button type="button" className="inventory-button inventory-compare" disabled={!dirty}
                  title={compare ? 'Вернуть примерку' : 'Сравнить с профилем'}
                  aria-pressed={compare} onClick={() => { setCompare(!compare); playClick(); }}>
                  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" shapeRendering="crispEdges">
                    <path fill="currentColor" d="M11 2h2v20h-2zM9 5H2v14h7v-2H4V7h5zM15 5h7v14h-7z"/>
                  </svg>
                  <span>{compare ? 'Вернуть примерку' : 'Сравнить с профилем'}</span>
                </button>
              </div>
              <div ref={stage} className="inventory-fitting__stage" tabIndex={0} role="group" aria-label="Примерка одежды. Стрелки влево и вправо — поворот."
                onKeyDown={handlePreviewKeys} onPointerDown={beginTurn} onPointerUp={finishTurn}
                onLostPointerCapture={event => { if (turnStart.current?.pointer === event.pointerId) turnStart.current = null; }}
                data-outfit-state={dirty ? 'draft' : 'saved'}>
                <AvatarPreview avatar={previewAvatar} direction={direction} onRigLoaded={setRigRevision} />
                <span className="inventory-fitting__state" role="status">{character && !hideHeadwear && <strong>{character.name} · </strong>}{compare ? 'Образ в профиле' : hideHeadwear ? 'Головной убор скрыт только здесь' : dirty ? 'Примерка' : 'Сохранённый образ'}</span>
              </div>
            </section>
            <button type="button" className="inventory-dog" aria-label="Открыть каталог спутников" onClick={() => { focusSlot('companion'); playClick(); }}>
              <span aria-hidden="true">Спутники</span>
            </button>
            <div className="inventory-preview-controls" onKeyDown={handlePreviewKeys}>
              <div className="inventory-directions" aria-label="Ракурс персонажа">{DIRECTIONS.map((value) => <button type="button" key={value} className="inventory-segment" aria-pressed={direction === value} onClick={() => setDirection(value)}>{DIRECTION_LABELS[value]}</button>)}</div>
            </div>
            <p className="inventory-preview-hint">Потяните в сторону или нажмите  ←  →</p>
          </aside>

          <section className="inventory-main">
            <div className="inventory-tabs" role="tablist" aria-label="Раздел персонажа" onKeyDown={handleSectionKeys}>
              <button id="inventory-tab" type="button" role="tab" tabIndex={section === 'inventory' ? 0 : -1} aria-selected={section === 'inventory'} aria-controls="inventory-panel" className={`inventory-tab ${section === 'inventory' ? 'is-active' : ''}`} onClick={() => setSection('inventory')}><img className="inventory-tab-art" src={wardrobeIcon('backpack.field')} alt="" width={32} height={32} />Инвентарь <span>{INVENTORY_ITEMS.length}</span></button>
              <button id="badges-tab" type="button" role="tab" tabIndex={section === 'badges' ? 0 : -1} aria-selected={section === 'badges'} aria-controls="badges-panel" className={`inventory-tab ${section === 'badges' ? 'is-active' : ''}`} onClick={() => setSection('badges')}><img className="inventory-tab-art" src={wardrobeIcon('badge.meteo')} alt="" width={32} height={32} />Знаки отличия</button>
              <button id="appearance-tab" type="button" role="tab" tabIndex={section === 'appearance' ? 0 : -1} aria-selected={section === 'appearance'} aria-controls="appearance-panel" className={`inventory-tab ${section === 'appearance' ? 'is-active' : ''}`} onClick={() => openSection('appearance')}><img className="inventory-tab-art" src={wardrobeIcon('headwear.cap')} alt="" width={32} height={32} />Внешность</button>
            </div>
            {smallScreen && <div className="inventory-mirror">
              <LiveHero avatar={previewAvatar} direction={direction} />
              <button type="button" className="inventory-button" onClick={() => {
                stage.current?.focus();
                stage.current?.scrollIntoView({ block: 'center' });
              }}>К образу</button>
              <button type="button" className="inventory-button" onClick={() => {
                saveFooter.current?.focus();
                saveFooter.current?.scrollIntoView({ block: 'center' });
              }}>К сохранению</button>
            </div>}
            {section !== 'badges' && <div className="inventory-loadout" data-section={section}>
              <h2 className="inventory-subtitle">{dirty ? 'В примерке' : 'Сохранённые вещи'}</h2>
              <div className="inventory-slots" role="group" aria-label="Предметы на персонаже">
                {EQUIPMENT_SLOTS.map(slot => {
                  const item = OPTIONS[slot.id].find(entry => entry.id === avatar[slot.id]);
                  const occupied = item && item.id !== slot.empty;
                  const silhouette = !occupied && OPTIONS[slot.id].find(entry => entry.image)?.image;
                  return (
                    <button key={slot.id} type="button" className={`inventory-slot ${occupied ? 'has-item' : ''}`}
                      aria-label={`${slot.label}: ${item?.name ?? 'Пусто'}. Выбрать предмет`}
                      aria-pressed={section === 'inventory' && slotFilter === slot.id} onClick={() => focusSlot(slot.id)}>
                      <span className="inventory-slot__art" aria-hidden="true">
                        {item?.image ? <img src={item.image} alt="" width={64} height={64} />
                          : item?.iconLabel ? <span className="inventory-art-token">{item.iconLabel}</span>
                          : <>{silhouette && <img src={silhouette} alt="" width={64} height={64} />}<span className="inventory-slot-empty">+</span></>}
                      </span>
                      <span>{slot.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>}
            <div role="tabpanel" id="badges-panel" tabIndex={-1} aria-labelledby="badges-tab" hidden={section !== 'badges'}>
              {section === 'badges' && <EquipmentBadges equipment={visibleEquipment} loading={equipmentLoading} error={equipmentError} selecting={selectingBadge} onReload={() => void loadEquipment()} onSelect={(id) => void selectBadge(id)} />}
            </div>
            <div role="tabpanel" id="inventory-panel" aria-labelledby="inventory-tab" hidden={section !== 'inventory'}>
              {section === 'inventory' && <AvatarOptionGrid avatar={avatar} selectedId={selectedId} category={category} query={query} equippedOnly={equippedOnly} tools={visibleEquipment?.tools} rewards={rewards.data} rewardsLoading={rewards.loading} rewardsError={rewards.error} onReloadRewards={rewards.reload} onOpenRewards={onOpenRewards ? () => requestLeave('rewards') : undefined} onSelect={selectItem} slotFilter={slotFilter} onCategoryChange={next => { setSlotFilter(undefined); setCategory(next); }} onQueryChange={setQuery} onEquippedOnlyChange={setEquippedOnly} onEquip={updateOption} />}
            </div>
            <div role="tabpanel" id="appearance-panel" aria-labelledby="appearance-tab" hidden={section !== 'appearance'}>
              {section === 'appearance' && <AvatarAppearance avatar={avatar} onSelect={updateOption} showFace={showFace} onShowFace={() => { setCompare(false); setShowFace((current) => !current); }} onSuggest={suggestLook} />}
            </div>
            {section !== 'badges' && <section className="inventory-presets" aria-labelledby="inventory-presets-title"><h2 id="inventory-presets-title">Готовые комплекты</h2><div>{STYLE_PRESETS.map((preset) => <button key={preset.id} type="button" className="inventory-preset"
                  aria-pressed={sameAvatar(avatar, { ...avatar, ...preset.avatar })}
                  onClick={() => tryOutfit({ ...avatar, ...preset.avatar })}><img src={preset.image} alt="" width={40} height={40} /><span>{preset.name}</span></button>)}</div></section>}
          </section>
        </fieldset>

        <footer ref={saveFooter} className="inventory-footer" tabIndex={-1} aria-label="Сохранение персонажа">
          <div className="inventory-save-state"><strong>{saving ? 'Сохраняем…' : notice?.kind === 'error' ? 'Сохранение не подтверждено' : dirty ? 'Есть несохранённые изменения' : portraitOutdated ? 'Доступен обновлённый портрет' : portraitSaved ? 'Персонаж сохранён' : 'Портрет ещё не сохранён'}</strong>{notice ? <p className={`inventory-notice inventory-notice--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p> : dirty && <span>{draftStored ? 'Сохраните образ, чтобы обновить портрет в профиле.' : 'Сохраните персонажа перед уходом: браузер не сохранил черновик.'}</span>}</div>
          <div className="inventory-footer__actions">
            <button type="button" className="inventory-button" disabled={!dirty || busy || Boolean(pendingDraft)} onClick={() => { tryOutfit({ ...savedAvatar }); setNotice({ kind: 'info', text: 'Возвращён сохранённый образ.' }); }}>Отменить изменения</button>
            <button type="button" className={`inventory-button${onContinueToLevel ? '' : ' inventory-button--primary'}`} disabled={!saveRequired || busy || Boolean(pendingDraft)} onClick={() => void save()}>{saving ? 'Сохранение…' : !dirty && portraitOutdated ? 'Обновить портрет' : 'Сохранить персонажа'}</button>
            {onContinueToLevel && <button type="button" className="inventory-button inventory-button--primary inventory-continue" disabled={busy || Boolean(pendingDraft)} onClick={() => void save('level')}>{saving ? 'Сохранение…' : saveRequired ? 'Сохранить и продолжить' : continueLabel}</button>}
          </div>
        </footer>
        <section className="inventory-profile-summary" aria-labelledby="inventory-saved-portrait-title">
          <div className="inventory-saved-portrait" data-confirmed-portrait={savedPortrait?.sha256}>
            <SavedAvatarPortrait portrait={savedPortrait} size={80} />
            <div><h2 id="inventory-saved-portrait-title">Портрет в профиле</h2>
              <p>{portraitSaved ? 'Используется на станции и в новых раундах.' : 'Появится после сохранения персонажа.'}</p>
            </div>
          </div>
          {visibleEquipment && <EquipmentSummary snapshot={visibleEquipment.nextShift} dirty={dirty} stale={equipmentLoading || Boolean(equipmentError)} onOpenBadges={openBadges} />}
          {!visibleEquipment && <div className="equipment-summary equipment-summary--loading"><p>{equipmentLoading ? 'Проверяем снаряжение…' : 'Не удалось загрузить эффекты снаряжения.'}</p>{!equipmentLoading && <button type="button" className="inventory-button" disabled={busy || Boolean(pendingDraft)} onClick={() => void loadEquipment()}>Повторить загрузку</button>}</div>}
        </section>
        <section className="equipment-ledger" aria-label="Ваш учебный журнал">
          <div><img src={wardrobeIcon('held.tablet')} alt="" width={44} height={44} /><span>Завершено смен<strong>{visibleEquipment ? visibleEquipment.stats.completedShifts : '—'}</strong></span></div>
          <div><img src={wardrobeIcon('held.pencil')} alt="" width={44} height={44} /><span>Верно самостоятельно<strong>{visibleEquipment ? visibleEquipment.stats.unassistedCorrect : '—'}</strong></span></div>
          <div><img src={wardrobeIcon('badge.meteo')} alt="" width={44} height={44} /><span>Знаки отличия<strong>{visibleEquipment ? `${badges} / ${visibleEquipment.catalog.length}` : '—'}</strong></span></div>
          <p>{equipmentLoading ? 'Обновляем журнал…' : equipmentError ? 'Журнал требует обновления' : 'Личный учебный прогресс'}<span>Рейтинговый режим — без усилений</span></p>
        </section>

      </div>
      <dialog ref={exitDialog} className="inventory-exit-dialog" tabIndex={-1} onKeyDown={keepTabInDialog} onCancel={(event) => { event.preventDefault(); if (!saving) setConfirmExit(false); }} aria-labelledby="inventory-exit-title">
        <PixelScrollArea label="Несохранённая примерка" className="inventory-exit-scroll">
        <h2 id="inventory-exit-title">Сохранить изменения?</h2><p>Вы изменили образ персонажа. Перед выходом из примерочной его можно сохранить.</p>
        <div className="inventory-exit-actions"><button type="button" className="inventory-button inventory-button--primary" disabled={saving} onClick={() => void save('back')}>{saving ? 'Сохранение…' : 'Сохранить и выйти'}</button><button type="button" className="inventory-button" disabled={saving} onClick={() => { clearAvatarDraft(avatarDraftStorage(), user.id); setConfirmExit(false); leaveEditor(); }}>Выйти без сохранения</button><button type="button" className="inventory-button" disabled={saving} onClick={() => setConfirmExit(false)}>Продолжить примерку</button></div>
        </PixelScrollArea>
      </dialog>
    </main>
  );
}
