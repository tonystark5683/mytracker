/**
 * On-phone crash log (D-049): uncaught errors and screen errors are saved to the
 * phone's database and shown in Settings. Nothing leaves the phone.
 * Errors that happen before the database is open wait in memory (up to 20).
 */
import { type AppError, type HealthDb, recordError } from './store';

let current: HealthDb | null = null;
const pending: AppError[] = [];

function toAppError(where: string, error: unknown): AppError {
  const e = error instanceof Error ? error : new Error(String(error));
  return { atMs: Date.now(), where, message: `${e.name}: ${e.message}`, stack: e.stack ?? null };
}

/** Record an error. Never throws. */
export function logCrash(where: string, error: unknown): void {
  const entry = toAppError(where, error);
  if (current) recordError(current, entry).catch(() => {});
  else if (pending.length < 20) pending.push(entry);
}

/** Called once the database is open: saves anything that happened before. */
export function attachCrashLog(db: HealthDb): () => void {
  current = db;
  for (const e of pending.splice(0)) recordError(db, e).catch(() => {});
  return () => {
    if (current === db) current = null;
  };
}

let installed = false;

/** Record uncaught JavaScript errors, then let React Native handle them as before. */
export function installGlobalErrorHandler(): void {
  if (installed || typeof ErrorUtils === 'undefined') return;
  installed = true;
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    logCrash(isFatal ? 'fatal' : 'uncaught', error);
    previous(error, isFatal);
  });
}
