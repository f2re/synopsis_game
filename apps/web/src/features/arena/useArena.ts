import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, authenticatedRequest, getSessionToken } from '../../api';
import type { ArenaAction, ArenaView } from './contract';

interface Snapshot extends ArenaView { received: number }

// At most one in-flight request. A write supersedes a poll. Even if abort
// races JSON parsing, an old GET must never rewind the next round or session.
export function useArena() {
  const pending = useRef<{ controller: AbortController; writing: boolean } | null>(null);
  const [view, setView] = useState<Snapshot>();
  const [busy, setBusy] = useState<ArenaAction['action'] | null>(null);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [now, setNow] = useState(0);

  const request = useCallback(async (action?: ArenaAction) => {
    if (pending.current && (!action || pending.current.writing)) return false;
    pending.current?.controller.abort();
    const controller = new AbortController();
    pending.current = { controller, writing: Boolean(action) };
    const token = getSessionToken();
    const current = () => pending.current?.controller === controller && token === getSessionToken();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    if (action) {
      setBusy(action.action);
      setError('');
    }
    try {
      const next = await authenticatedRequest<ArenaView>('/api/arena', {
        ...(action && { method: 'POST', body: JSON.stringify(action) }),
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!current()) return false;
      if (!Number.isFinite(next?.serverNow) || (next.room !== null &&
        (!Array.isArray(next.room?.players) || !next.room.players[next.room.me] ||
         !Array.isArray(next.room.pairs) || !['cup', 'duel', 'teams'].includes(next.room.mode)))) {
        throw new Error('Invalid response');
      }
      setView({ ...next, received: performance.now() });
      setNow(next.serverNow);
      setUnavailable(false);
      setError('');
      return true;
    } catch (reason) {
      if (!current()) return false;
      if (reason instanceof ApiError && reason.status < 500) {
        setError(reason.message);
      } else {
        setUnavailable(true);
      }
      return false;
    } finally {
      clearTimeout(timeout);
      if (pending.current?.controller === controller) {
        pending.current = null;
        setBusy(null);
      }
    }
  }, []);

  useEffect(() => {
    void request();
    return () => {
      pending.current?.controller.abort();
      pending.current = null;
    };
  }, [request]);

  const live = view?.room?.status === 'active' || view?.room?.status === 'waiting';
  useEffect(() => {
    const refresh = () => { if (!document.hidden) void request(); };
    document.addEventListener('visibilitychange', refresh);
    const timer = live || unavailable ? window.setInterval(refresh, 1500) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, [request, live, unavailable]);

  useEffect(() => {
    if (!view || !live) return;
    const tick = () => setNow(view.serverNow + performance.now() - view.received);
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [view, live]);

  return { room: view?.room, now, busy, request, unavailable, error };
}
