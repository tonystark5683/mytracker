/** Text for Today's band status pill (D-095). Pure, so it is unit-tested. */
import type { BandLinkState } from './band-link';

export type Kind = 'ok' | 'busy' | 'off' | 'none';

export type PillInfo = { kind: Kind; text: string; hint: string };

const ago = (ms: number, now: number): string => {
  const min = Math.round((now - ms) / 60_000);
  return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
};

/** What the pill says for a band state (pure, unit-tested). */
export function pillInfo(
  s: Pick<BandLinkState, 'connection' | 'healthReady' | 'lastSyncAt' | 'remembered' | 'bluetooth'>,
  now: number,
): PillInfo {
  if (s.connection === 'ready' && s.healthReady) {
    const synced = s.lastSyncAt ? ` · synced ${ago(s.lastSyncAt, now)}` : ' · syncing…';
    return { kind: 'ok', text: `Band connected${synced}`, hint: 'Opens band settings' };
  }
  if (s.connection === 'ready' || s.connection === 'connected' || s.connection === 'connecting')
    return { kind: 'busy', text: s.connection === 'connecting' ? 'Connecting to your band…' : 'Band connected · setting up…', hint: '' };
  if (!s.remembered) return { kind: 'none', text: 'No band yet · tap to connect it', hint: 'Opens the Band tab' };
  if (s.bluetooth !== 'poweredOn' && s.bluetooth !== 'checking')
    return { kind: 'off', text: 'Bluetooth is off · turn it on to connect', hint: '' };
  return { kind: 'off', text: 'Band not connected · tap to reconnect', hint: 'Tries to connect to your band' };
}
