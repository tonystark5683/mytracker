import { pillInfo } from '../pill-info';

const now = 1_800_000_000_000;
const base = { connection: 'idle', healthReady: false, lastSyncAt: null, remembered: { id: 'x', name: 'Galaxy Fit3' }, bluetooth: 'poweredOn' } as const;

describe('Today band status pill (D-095)', () => {
  it('connected: battery and last sync, tap opens band settings', () => {
    const i = pillInfo({ ...base, connection: 'ready', healthReady: true, lastSyncAt: now - 3 * 60_000 }, now);
    expect(i).toEqual({ kind: 'ok', text: 'Band connected · synced 3 min ago', hint: 'Opens band settings' });
  });

  it('connecting and setting up are busy, with no tap', () => {
    expect(pillInfo({ ...base, connection: 'connecting' }, now)).toMatchObject({ kind: 'busy', text: 'Connecting to your band…', hint: '' });
    expect(pillInfo({ ...base, connection: 'ready' }, now)).toMatchObject({ kind: 'busy', text: 'Band connected · setting up…' });
  });

  it('not connected: tap to reconnect; Bluetooth off says so', () => {
    expect(pillInfo({ ...base, connection: 'disconnected' }, now)).toMatchObject({ kind: 'off', text: 'Band not connected · tap to reconnect' });
    expect(pillInfo({ ...base, bluetooth: 'poweredOff' }, now)).toMatchObject({ kind: 'off', text: 'Bluetooth is off · turn it on to connect', hint: '' });
  });

  it('no band yet points to the Band tab', () => {
    expect(pillInfo({ ...base, remembered: null }, now)).toMatchObject({ kind: 'none', hint: 'Opens the Band tab' });
  });
});
