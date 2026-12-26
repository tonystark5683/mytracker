/**
 * On-phone crash log (D-049): uncaught errors and screen errors are saved to the
 * phone's database and shown in Settings. Nothing leaves the phone.
 * Errors that happen before the database is open wait in memory (up to 20).
 */
import { type AppError, type HealthDb, recordError } from './store';

let current: HealthDb | null = null;
/** A synchronous insert, for fatal errors: the app may close before an async write finishes. */
let writeNow: ((e: AppError) => void) | null = null;
const pending: AppError[] = [];

function toAppError(where: string, error: unknown): AppError {
  const e = error instanceof Error ? error : new Error(String(error));
  return { atMs: Date.now(), where, message: `${e.name}: ${e.message}`, stack: e.stack ?? null };
}

/** Record an error. Never throws. Fatal errors are written synchronously when possible. */
export function logCrash(where: string, error: unknown, fatal = false): void {
  const entry = toAppError(where, error);
  if (fatal && writeNow) {
    try {
      writeNow(entry);
      return;
    } catch {
      // fall through to the async write
    }
  }
  if (current) recordError(current, entry).catch(() => {});
  else if (pending.length < 20) pending.push(entry);
}

/** Called once the database is open: saves anything that happened before. */
export function attachCrashLog(db: HealthDb, writeSync?: (e: AppError) => void): () => void {
  current = db;
  writeNow = writeSync ?? null;
  for (const e of pending.splice(0)) recordError(db, e).catch(() => {});
  return () => {
    if (current === db) {
      current = null;
      writeNow = null;
    }
  };
}

let installed = false;

/** Record uncaught JavaScript errors, then let React Native handle them as before. */
export function installGlobalErrorHandler(): void {
  if (installed || typeof ErrorUtils === 'undefined') return;
  installed = true;
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    logCrash(isFatal ? 'fatal' : 'uncaught', error, !!isFatal);
    previous(error, isFatal);
  });
}
