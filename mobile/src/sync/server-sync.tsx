/**
 * Runs phone ↔ server sync in the app (Cycle 6): the iPhone uploads a few seconds after each saved
 * batch and when the app opens (D-073); an iPad downloads when it opens, on pull-to-refresh and on
 * "Sync now" (D-071). Status (last sync, last error, records waiting) is kept for the Settings card.
 */
import { useAuth } from '@clerk/expo';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { useBand } from '@/band/band-link';
import { getSetting, type HealthDb, setSetting } from '@/health/store';

import { API_URL, downloadNew, uploadPending } from './sync';

export const IS_IPAD = Platform.OS === 'ios' && Platform.isPad;

export type SyncStatus = { lastSyncAt: number | null; lastError: string | null; waiting: number; running: boolean };
type SyncApi = { status: SyncStatus; syncNow: () => Promise<void> };

const SyncContext = createContext<SyncApi | null>(null);

export function ServerSyncProvider({ db, children }: { db: HealthDb; children: ReactNode }) {
  const { getToken, isSignedIn } = useAuth();
  const band = useBand();
  const { savedVersion } = band.state;
  const { dataChanged } = band;
  const [status, setStatus] = useState<SyncStatus>({ lastSyncAt: null, lastError: null, waiting: 0, running: false });
  const running = useRef(false);
  // Keep the latest getToken in a ref so syncNow stays the same function across renders (BUG-008).
  const tokenRef = useRef(getToken);
  useEffect(() => {
    tokenRef.current = getToken;
  }, [getToken]);

  const countWaiting = useCallback(async () => {
    const r = await db.getFirstAsync<{ n: number }>(
      `SELECT (SELECT COUNT(*) FROM steps WHERE uploaded = 0) + (SELECT COUNT(*) FROM vitals WHERE uploaded = 0)
        + (SELECT COUNT(*) FROM sleep_episodes WHERE uploaded = 0) + (SELECT COUNT(*) FROM sleep_stages WHERE uploaded = 0) AS n`,
    );
    return r?.n ?? 0;
  }, [db]);

  const syncNow = useCallback(async () => {
    if (running.current || !isSignedIn) return;
    running.current = true;
    setStatus((s) => ({ ...s, running: true }));
    const deps = { apiUrl: API_URL, getToken: () => tokenRef.current() };
    try {
      if (IS_IPAD) {
        const { received } = await downloadNew(db, deps);
        if (received > 0) dataChanged();
      } else {
        await uploadPending(db, deps);
      }
      const at = Date.now();
      await setSetting(db, 'sync.lastSyncAt', String(at));
      setStatus({ lastSyncAt: at, lastError: null, waiting: await countWaiting(), running: false });
    } catch (e) {
      // Offline or server asleep: keep the data, try again next time.
      setStatus({ lastSyncAt: Number((await getSetting(db, 'sync.lastSyncAt')) ?? 0) || null, lastError: String((e as Error).message ?? e), waiting: await countWaiting(), running: false });
    } finally {
      running.current = false;
    }
  }, [db, isSignedIn, countWaiting, dataChanged]);

  // On open and whenever the app comes back to the screen.
  useEffect(() => {
    const first = setTimeout(() => syncNow(), 500);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncNow());
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, [syncNow]);

  // iPhone: a few seconds after new band data is saved (batches arrive in bursts).
  useEffect(() => {
    if (IS_IPAD || savedVersion === 0) return;
    const t = setTimeout(() => syncNow(), 5_000);
    return () => clearTimeout(t);
  }, [savedVersion, syncNow]);

  return <SyncContext.Provider value={{ status, syncNow }}>{children}</SyncContext.Provider>;
}

export function useServerSync(): SyncApi {
  const v = useContext(SyncContext);
  if (!v) throw new Error('useServerSync must be used inside <ServerSyncProvider>');
  return v;
}
