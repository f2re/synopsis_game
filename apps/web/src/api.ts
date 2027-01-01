export type UserRole = 'student' | 'instructor' | 'content_author' | 'method_reviewer' | 'display' | 'admin';
export type UserStatus = 'active' | 'disabled';

export type CharacterId = 'sasha' | 'varya' | 'misha' | 'lera' | 'zhenya';
export interface AvatarProfile {
  characterId?: CharacterId;
  skinTone: string;
  hair: string;
  hairColor: string;
  headwear: string;
  top: string;
  bottom: string;
  footwear: string;
  backpack: string;
  heldItem: string;
  companion: string;
  badge: string;
}

/** Immutable, dressed PNG produced with the saved appearance by the server. */
export interface AvatarPortrait {
  version: 1;
  sourceRevision: string;
  appearanceKey: string;
  sha256: string;
  width: 160;
  height: 160;
  pngDataUrl: string;
}

export interface SessionUser {
  id: string;
  displayName: string;
  groupId: string;
  roles: UserRole[];
  status: UserStatus;
  avatar: AvatarProfile;
  avatarPortrait?: AvatarPortrait;
  createdAt: string;
  codeSet?: boolean;
  lastLoginAt?: string;
}

export interface AdminUser extends SessionUser { disabledAt?: string; lockedUntil?: string; }
export interface RosterUser { id: string; displayName: string; groupId: string; hasCode?: boolean; }
export interface TaskOption { id: number; label: string; }
export interface TaskStep { id: number; label: string; }

export interface StationPlotObservation {
  id: string;
  stationId?: string;
  field?: 'T' | 'Td' | string;
  label: string;
  value: string;
  display?: string;
  numericValue?: number;
  wind?: { directionDeg: number; speedMs: number };
}
export interface StationPlotSlot {
  id: string;
  stationId?: string;
  x: number;
  y: number;
  kind: 'text' | 'wind' | string;
}
export interface StationPlotPayload {
  profile?: string;
  station?: { id?: string; name?: string } | null;
  canvas?: { width: number; height: number };
  observations: StationPlotObservation[];
  slots: StationPlotSlot[];
}
export interface StationBoardStation { id: string; name: string; x: number; y: number; }
export interface StationBoardPayload {
  profile?: string;
  canvas: { width: number; height: number };
  stations: StationBoardStation[];
  observations: StationPlotObservation[];
  slots: StationPlotSlot[];
}
export interface FindErrorPayload {
  profile?: string;
  rule?: string | null;
  canvas: { width: number; height: number };
  stations: StationBoardStation[];
  observations: StationPlotObservation[];
}
export interface StationPlotComponentResult {
  observationId: string;
  submittedSlotId: string | null;
  expectedSlotId: string;
  correct: boolean;
}
export interface DependencyViolation { before: string; after: string; }
export interface ShiftFeedbackDetails {
  components?: StationPlotComponentResult[];
  selectedStationId?: string;
  expectedStationId?: string;
  violations?: DependencyViolation[];
  multipleOrdersAllowed?: boolean;
}
export interface ShiftTask {
  instanceId: string;
  definitionId: string;
  contentPack: string;
  type: string;
  difficulty: number;
  question: string;
  response: { kind: 'numeric' | 'choice' | 'sequence' | 'dependencySequence' | 'stationPlot' | 'stationBoard' | 'findError' | string; unit?: string | null };
  payload?: {
    group?: string;
    encoded?: string;
    options?: TaskOption[];
    steps?: TaskStep[];
    profile?: string;
    rule?: string | null;
    station?: { id?: string; name?: string } | null;
    stations?: StationBoardStation[];
    canvas?: { width: number; height: number };
    observations?: StationPlotObservation[];
    slots?: StationPlotSlot[];
  };
}
export interface ShiftProgress { answered: number; correct: number; current: number; total: number; }

export interface EquipmentEffects { reference: number; retry: number; }
export interface EquipmentSnapshot {
  /** Absent only in a legacy shift which did not save a complete appearance. */
  avatarSnapshot?: AvatarProfile;
  avatarPortrait?: AvatarPortrait;
  badgeId: string | null;
  badgeName: string | null;
  heldItem: string;
  enabled: boolean;
  charges: EquipmentEffects;
  remaining: EquipmentEffects;
  assistedTasks: number;
}
export interface EquipmentBadge {
  id: string;
  name: string;
  description: string;
  image: string;
  effectDescription: string;
  effects: EquipmentEffects;
  unlocked: boolean;
  equipped: boolean;
  unlock: { current: number; target: number; description: string };
  earnedAt?: string;
}

export interface EquipmentResponse {
  loadout: { badgeId: string | null };
  catalog: EquipmentBadge[];
  stats: { completedShifts: number; unassistedCorrect: number; practiceDays: number };
  nextShift: EquipmentSnapshot;
  rules: { chargeCap: number; description: string };
  tools: Array<{ id: string; effects: EquipmentEffects; effectDescription: string }>;
}

export interface RewardView {
  id: string;
  title: string;
  description: string;
  image: string;
  icon?: 'thermometer' | 'barometer' | 'weathervane' | 'lamp' | 'token' | 'certificate';
  kind: 'tool' | 'badge' | 'companion' | 'decoration' | 'certificate';
  status: 'earned' | 'locked' | 'unavailable';
  condition: string;
  progress: { current: number; target: number };
  earnedAt?: string;
  avatarSlot?: 'heldItem' | 'badge' | 'companion';
  avatarItemId?: string;
  trainingBadgeId?: string;
  action?: { href: string; label: string };
}
export interface RewardsResponse { catalog: RewardView[]; earnedCount: number; total: number; }
export type RewardGrant = Pick<RewardView, 'id' | 'title' | 'image' | 'icon'>;

export interface ShiftReference {
  instanceId: string;
  explanation: string;
  sources: Array<{ sourceId: string; title: string; locator: string }>;
  assisted: true;
}
export interface ShiftReward {
  newBadges: EquipmentBadge[];
  newRewards?: RewardGrant[];
  completedShifts: number;
  unassistedCorrect: number;
  practiceDays: number;
}

export interface PracticeReviewEntry {
  answered: number;
  instanceId: string;
  question: string;
  firstAttemptCorrect: boolean;
  correct: boolean;
  retried: boolean;
  assisted: boolean;
  explanation: string;
}
export interface PracticeResult {
  shiftId: string;
  completed: boolean;
  answered: number;
  correct: number;
  total: number;
  equipment: EquipmentSnapshot;
  reward?: ShiftReward;
  review: PracticeReviewEntry[];
}
export interface PracticeScore { shiftId: string; correct: number; total: number; }
export interface PracticeOverview {
  active: ShiftProgress | null;
  latest: PracticeScore | null;
  challenge?: { best: PracticeScore; previousBest: PracticeScore | null };
  blitzEligible: boolean;
  blitz: { progress: ShiftProgress; remainingMs: number } | null;
}
export interface ShiftStartResponse {
  review: PracticeReviewEntry[];
  shiftId: string;
  mode: string;
  contentPack: string;
  contentStatus: string;
  task: ShiftTask;
  progress: ShiftProgress;
  equipment: EquipmentSnapshot;
  retryAvailable: boolean;
  reference?: ShiftReference;
}
export interface ShiftAnswerResponse {
  status: 'answered' | 'retry-offered';
  retryAvailable: boolean;
  feedback: {
    correct: boolean;
    firstAttemptCorrect: boolean;
    correctAnswer?: unknown;
    details?: ShiftFeedbackDetails | null;
    explanation: string;
    principleTags: string[];
    sources: Array<{ sourceId: string; title: string; locator: string }>;
    retried?: boolean;
    assisted?: boolean;
  };
  answered: number;
  completed: boolean;
  nextTask: ShiftTask | null;
  progress: ShiftProgress;
  equipment: EquipmentSnapshot;
  reward?: ShiftReward;
}

export interface BlitzSession {
  id: string;
  mode: 'blitz-practice';
  status: 'active' | 'completed';
  rulesVersion: string;
  durationSeconds: number;
  startedAt: string;
  deadlineAt: string;
  serverNow: string;
  completedAt?: string;
  finishReason?: 'answered' | 'timeout';
  contentPack: string;
  contentStatus: string;
  avatarSnapshot: AvatarProfile;
  equipment: EquipmentSnapshot;
  progress: ShiftProgress;
  task: ShiftTask | null;
  review: Array<{ instanceId: string; question: string; correct: boolean; explanation: string; sources: Array<{ sourceId: string; title: string; locator: string }> }>;
}

export interface BlitzLobby {
  mode: 'blitz-practice';
  rulesVersion: string;
  durationSeconds: number;
  total: number;
  eligible: boolean;
  completedShifts: number;
  contentPack: string;
  contentStatus: string;
  session: BlitzSession | null;
}

export interface BlitzAnswerResponse {
  accepted: boolean;
  feedback?: ShiftAnswerResponse['feedback'];
  session: BlitzSession;
}

export interface CourseStage {
  activeId: string | null;
  id: string;
  number: number;
  title: string;
  minimum: number;
  total: number;
  best: number | null;
  done: boolean;
  missing: string[];
  answered: number | null;
  lastId: string | null;
}
export interface CourseReview {
  question: string;
  selected: string;
  expected: string;
  correct: boolean;
  explanation: string;
  sources: Array<{ sourceId: string; locator?: string }>;
}
export interface CourseSession {
  id: string;
  stageId: string;
  answered: number;
  total: number;
  passed: boolean;
  task: ShiftTask | null;
  review: CourseReview[];
}
export interface LevelOneReview {
  instanceId: string;
  definitionId: string;
  question: string;
  answer: unknown;
  correct: boolean;
  assisted: boolean;
  correctAnswer: unknown;
  explanation: string;
  sources: ShiftReference['sources'];
}

export interface LevelOneSession {
  id: string;
  shiftId: string;
  levelId: 'first-codepost';
  title: string;
  mode: 'level-one';
  status: 'active' | 'completed';
  rulesVersion: string;
  startedAt: string;
  completedAt?: string;
  contentPack: string;
  contentStatus: string;
  progress: ShiftProgress;
  unassistedCorrect: number;
  assistedTasks: number;
  task: ShiftTask | null;
  equipment: EquipmentSnapshot;
  review: LevelOneReview[];
  rewardsGranted: RewardGrant[];
  reference?: ShiftReference;
}

export interface LevelOneLobby {
  levelId: 'first-codepost';
  title: string;
  total: number;
  help: { reference: 'free'; retry: false; timer: false };
  completedRuns: number;
  bestCorrect: number;
  session: LevelOneSession | null;
}

export interface LevelOneAnswerResponse {
  accepted: true;
  feedback: ShiftAnswerResponse['feedback'];
  session: LevelOneSession;
}

const TOKEN_KEY = 'synopsis.session.token';
export const SESSION_EXPIRED_EVENT = 'synopsis:session-expired';
let memoryToken: string | null = null;
let storageUnavailable = false;
let authenticationGeneration = 0;

/** Closing a login form or leaving the app invalidates every pending login response. */
export function cancelPendingLogin(): void { authenticationGeneration += 1; }

export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) { super(message); }
}
export function getSessionToken(): string | null {
  if (storageUnavailable) return memoryToken;
  try { memoryToken = sessionStorage.getItem(TOKEN_KEY); } catch { storageUnavailable = true; }
  return memoryToken;
}
export function setSessionToken(token: string | null): void {
  memoryToken = token;
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
    storageUnavailable = false;
  } catch { storageUnavailable = true; }
}
export function authenticatedRequest<T>(path: string, init: RequestInit = {}) {
  return request<T>(path, init, true);
}

async function request<T>(path: string, init: RequestInit = {}, authenticated = false): Promise<T> {
  const headers = new Headers(init.headers);
  let requestToken: string | null = null;
  headers.set('accept', 'application/json');
  if (init.body) headers.set('content-type', 'application/json');
  if (authenticated) {
    requestToken = getSessionToken();
    if (!requestToken) throw new ApiError(401, 'Сессия отсутствует', 'session_required');
    headers.set('authorization', `Bearer ${requestToken}`);
  }
  const response = await fetch(path, { ...init, headers });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    // A wrong current code also uses 401, but does not invalidate its session.
    const sessionRejected = payload.code === 'invalid_session' || payload.code === 'session_required';
    // A late reply from an old account must never close a newer session.
    if (response.status === 401 && sessionRejected && requestToken && getSessionToken() === requestToken) {
      setSessionToken(null);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(response.status, String(payload.error ?? 'Ошибка запроса'), String(payload.code ?? ''));
  }
  return payload as T;
}

// Both sign-in forms and session restoration must receive the same usable
// profile. A proxy may return an HTML page with a successful HTTP status.
function checkedProfile(user: SessionUser): SessionUser {
  if (!user || typeof user.id !== 'string' || !user.id.trim() || typeof user.displayName !== 'string' ||
      typeof user.groupId !== 'string' || !Array.isArray(user.roles) || user.status !== 'active' ||
      !user.avatar || typeof user.avatar !== 'object') {
    throw new ApiError(502, 'Сервер не вернул профиль. Повторите вход.', 'invalid_profile');
  }
  return user;
}

async function signIn(path: string, credentials: { code: string; userId?: string }): Promise<SessionUser> {
  const generation = ++authenticationGeneration;
  const result = await request<{ token: string; user: SessionUser }>(path, { method: 'POST', body: JSON.stringify(credentials) });
  if (typeof result?.token !== 'string' || !result.token.trim()) {
    throw new ApiError(502, 'Сервер не подтвердил вход. Попробуйте ещё раз.', 'invalid_session_reply');
  }
  try {
    if (generation !== authenticationGeneration) throw new ApiError(409, 'Вход отменён. Войдите снова.', 'login_cancelled');
    const profile = checkedProfile(result.user);
    if ((credentials.userId !== undefined && profile.id !== credentials.userId) ||
        (path === '/api/admin/login' && !profile.roles.includes('admin'))) {
      throw new ApiError(502, 'Сервер вернул другой профиль. Повторите вход.', 'invalid_profile');
    }
    setSessionToken(result.token);
    return profile;
  } catch (error) {
    // Discard only the orphaned session. Never log out a newer profile.
    if (getSessionToken() !== result.token) {
      void request('/api/identity/logout', { method: 'POST', headers: { authorization: `Bearer ${result.token}` } }).catch(() => undefined);
    }
    throw error;
  }
}

export const api = {
  async groups(signal?: AbortSignal): Promise<string[]> { return (await request<{ groups: string[] }>('/api/identity/groups', { signal })).groups; },
  async roster(groupId: string, signal?: AbortSignal): Promise<RosterUser[]> { return (await request<{ users: RosterUser[] }>(`/api/identity/roster?group=${encodeURIComponent(groupId)}`, { signal })).users; },
  login(userId: string, code: string) { return signIn('/api/identity/login', { userId, code }); },
  adminLogin(code: string) { return signIn('/api/admin/login', { code }); },
  async setCode(newCode: string, currentCode?: string): Promise<SessionUser> { return (await request<{ user: SessionUser }>('/api/identity/set-code', { method: 'POST', body: JSON.stringify({ newCode, currentCode }) }, true)).user; },
  async logout(signal?: AbortSignal): Promise<void> {
    cancelPendingLogin();
    if (!getSessionToken()) return;
    // request captures the departing token synchronously; clear locally before awaiting the network.
    const revocation = request('/api/identity/logout', { method: 'POST', signal }, true);
    setSessionToken(null);
    await revocation;
  },
  async me(signal?: AbortSignal): Promise<SessionUser> { return checkedProfile((await request<{ user: SessionUser }>('/api/identity/me', { signal }, true))?.user); },
  async renewStationPresence(signal: AbortSignal): Promise<number> {
    const { online } = await request<{ online: unknown }>('/api/station/presence', { method: 'POST', signal }, true);
    return typeof online === 'number' && Number.isSafeInteger(online) && online >= 0 ? online : 0;
  },
  async updateAvatar(avatar: AvatarProfile, signal?: AbortSignal): Promise<SessionUser> { return (await request<{ user: SessionUser }>('/api/identity/avatar', { method: 'PATCH', body: JSON.stringify({ avatar }), signal }, true)).user; },
  async equipment(signal?: AbortSignal): Promise<EquipmentResponse> { return request('/api/equipment', { signal }, true); },
  async rewards(signal?: AbortSignal): Promise<RewardsResponse> { return request('/api/rewards', { signal }, true); },
  async selectEquipmentBadge(badgeId: string | null, signal?: AbortSignal): Promise<EquipmentResponse> { return request('/api/equipment/loadout', { method: 'PATCH', body: JSON.stringify({ badgeId }), signal }, true); },
  async startShift(signal?: AbortSignal): Promise<ShiftStartResponse> { return request<ShiftStartResponse>('/api/shifts', { method: 'POST', signal }, true); },
  async currentShiftTask(shiftId: string): Promise<{ task: ShiftTask; progress: ShiftProgress; equipment: EquipmentSnapshot; retryAvailable: boolean; reference?: ShiftReference }> { return request(`/api/shifts/${encodeURIComponent(shiftId)}/task`, {}, true); },
  async shiftReference(shiftId: string, instanceId: string): Promise<ShiftReference & { equipment: EquipmentSnapshot }> { return request(`/api/shifts/${encodeURIComponent(shiftId)}/reference`, { method: 'POST', body: JSON.stringify({ instanceId }) }, true); },
  async revealShiftAnswer(shiftId: string, instanceId: string): Promise<ShiftAnswerResponse> { return request(`/api/shifts/${encodeURIComponent(shiftId)}/reveal`, { method: 'POST', body: JSON.stringify({ instanceId }) }, true); },
  async submitTaskAnswer(shiftId: string, instanceId: string, answer: unknown, attempt: 1 | 2 = 1): Promise<ShiftAnswerResponse> { return request<ShiftAnswerResponse>(`/api/tasks/${encodeURIComponent(instanceId)}/answer`, { method: 'POST', body: JSON.stringify({ shiftId, answer, attempt }) }, true); },
  async shiftResult(shiftId: string, signal?: AbortSignal): Promise<PracticeResult> {
    return request(`/api/shifts/${encodeURIComponent(shiftId)}/result`, { signal }, true);
  },
  async practiceOverview(signal?: AbortSignal): Promise<PracticeOverview> {
    const view = await request<PracticeOverview>('/api/shifts/overview', { signal }, true);
    if (typeof view?.blitzEligible !== 'boolean' || (view.active !== null && !Number.isInteger(view.active?.answered)) ||
        (view.latest !== null && !view.latest?.shiftId) || (view.blitz !== null && !view.blitz?.progress)) {
      throw new ApiError(502, 'Не удалось прочитать журнал занятий.', 'invalid_practice_overview');
    }
    return view;
  },
  async blitzLobby(signal?: AbortSignal): Promise<BlitzLobby> { return request('/api/blitz-practice', { signal }, true); },
  async course(signal?: AbortSignal): Promise<CourseStage[]> {
    const stages = await request<CourseStage[]>('/api/course', { signal }, true);
    if (!Array.isArray(stages) || stages.length === 0 || !stages.every(stage =>
      stage && typeof stage.id === 'string' && typeof stage.title === 'string' &&
      Number.isInteger(stage.number) && Number.isInteger(stage.total) && Number.isInteger(stage.minimum) &&
      typeof stage.done === 'boolean' && Array.isArray(stage.missing) && stage.missing.every((id: unknown) => typeof id === 'string')
    )) throw new ApiError(502, 'Некорректные данные курса. Обновите этапы.');
    return stages;
  },
  async courseRun(id: string, signal?: AbortSignal): Promise<CourseSession> {
    return request(`/api/course/${encodeURIComponent(id)}`, { signal }, true);
  },
  async startCourse(id: string, requestId: string, signal?: AbortSignal): Promise<CourseSession> {
    return request(`/api/course/${encodeURIComponent(id)}/start`, { method: 'POST', body: JSON.stringify({ requestId }), signal }, true);
  },
  async courseAnswer(id: string, instanceId: string, answer: unknown, signal?: AbortSignal): Promise<CourseSession> {
    return request(`/api/course/${encodeURIComponent(id)}/answer`, { method: 'POST', body: JSON.stringify({ instanceId, answer }), signal }, true);
  },
  async levelOneLobby(signal?: AbortSignal): Promise<LevelOneLobby> {
    const lobby = await request<LevelOneLobby>('/api/level-one', { signal }, true);
    const session = lobby?.session;
    // A missing record is not a new game. The server explicitly sends null
    // when a player has never started the level.
    if (lobby?.levelId !== 'first-codepost' || !Number.isInteger(lobby.total) || lobby.total < 1 ||
        (session !== null && (!session?.progress || session.progress.total !== lobby.total ||
          !['active', 'completed'].includes(session.status) || !Array.isArray(session.review) ||
          !Number.isInteger(session.progress.answered) || !Number.isInteger(session.progress.correct)))) {
      throw new ApiError(502, 'Не удалось прочитать прогресс. Повторите подключение.', 'invalid_level_lobby');
    }
    return lobby;
  },
  async startLevelOne(requestId: string, signal?: AbortSignal): Promise<LevelOneSession> { return request('/api/level-one', { method: 'POST', body: JSON.stringify({ requestId }), signal }, true); },
  async levelOneSession(id: string, signal?: AbortSignal): Promise<LevelOneSession> { return request(`/api/level-one/${encodeURIComponent(id)}`, { signal }, true); },
  async submitLevelOneAnswer(id: string, instanceId: string, answer: unknown, signal?: AbortSignal): Promise<LevelOneAnswerResponse> { return request(`/api/level-one/${encodeURIComponent(id)}/answer`, { method: 'POST', body: JSON.stringify({ instanceId, answer }), signal }, true); },
  async levelOneReference(id: string, instanceId: string, signal?: AbortSignal): Promise<ShiftReference & { equipment: EquipmentSnapshot }> { return request(`/api/level-one/${encodeURIComponent(id)}/reference`, { method: 'POST', body: JSON.stringify({ instanceId }), signal }, true); },
  async startBlitz(requestId: string, signal?: AbortSignal): Promise<BlitzSession> { return request('/api/blitz-practice', { method: 'POST', signal, body: JSON.stringify({ requestId }) }, true); },
  async blitzSession(id: string, signal?: AbortSignal): Promise<BlitzSession> { return request(`/api/blitz-practice/${encodeURIComponent(id)}`, { signal }, true); },
  async submitBlitzAnswer(id: string, instanceId: string, answer: unknown, signal?: AbortSignal): Promise<BlitzAnswerResponse> { return request(`/api/blitz-practice/${encodeURIComponent(id)}/answer`, { method: 'POST', signal, body: JSON.stringify({ instanceId, answer }) }, true); },
  async adminUsers(): Promise<AdminUser[]> { return (await request<{ users: AdminUser[] }>('/api/admin/users', {}, true)).users; },
  async createUser(input: { displayName: string; groupId: string; roles?: UserRole[]; initialCode?: string }): Promise<AdminUser> { return (await request<{ user: AdminUser }>('/api/admin/users', { method: 'POST', body: JSON.stringify(input) }, true)).user; },
  async batchCreateUsers(input: { groupId: string; roles?: UserRole[]; users: Array<{ displayName: string; initialCode?: string }> }): Promise<{ groupId: string; count: number; created: Array<AdminUser & { initialCode: string }> }> { return request('/api/admin/users/batch', { method: 'POST', body: JSON.stringify(input) }, true); },
  async setUserStatus(userId: string, status: UserStatus): Promise<AdminUser> { return (await request<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(userId)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }, true)).user; },
  async resetCode(userId: string, code?: string): Promise<void> { await request(`/api/admin/users/${encodeURIComponent(userId)}/reset-code`, { method: 'POST', body: JSON.stringify({ code }) }, true); },
};
