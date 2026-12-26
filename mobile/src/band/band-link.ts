/**
 * useBandLink: connects the native Fit3Ble transport (Swift) to BandSession (TypeScript).
 * Native side moves bytes; BandSession decides what to send (decision D-025).
 * Feature doc: .claude/features/band-connection.md
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import Fit3Ble, { type BluetoothState, type ConnectionEvent, type Fit3Device } from '../../modules/fit3-ble';
import { type Bytes, fromHex, hex } from './protocol/bytes';
import { totalSteps } from './protocol/health';
import { type Battery } from './protocol/messages';
import { type BandEvent, BandSession, type Output, type SetupStage } from './protocol/session';

export type LogLine = { at: number; text: string };

export type BandLinkState = {
  /** False in Expo Go and on web: the native module isn't there. */
  available: boolean;
  bluetooth: BluetoothState | 'checking';
  scanning: boolean;
  devices: Fit3Device[];
  connection: ConnectionEvent['state'] | 'idle';
  message: string | null;
  setup: SetupStage | null;
  firmware: string | null;
  battery: Battery | null;
  healthReady: boolean;
  stepsToday: number | null;
  lastSyncAt: number | null;
  log: LogLine[];
};

const MAX_LOG = 300;

const initial = (available: boolean): BandLinkState => ({
  available,
  bluetooth: 'checking',
  scanning: false,
  devices: [],
  connection: 'idle',
  message: null,
  setup: null,
  firmware: null,
  battery: null,
  healthReady: false,
  stepsToday: null,
  lastSyncAt: null,
  log: [],
});

const clock = {
  nowMs: () => Date.now(),
  utcOffsetSeconds: () => -new Date().getTimezoneOffset() * 60,
};

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export function useBandLink() {
  const [state, setState] = useState<BandLinkState>(() => initial(Fit3Ble !== null));
  const session = useRef<BandSession | null>(null);
  const writeChain = useRef<Promise<void>>(Promise.resolve());

  const patch = useCallback((p: Partial<BandLinkState>) => setState((s) => ({ ...s, ...p })), []);

  const addLog = useCallback((text: string) => {
    setState((s) => ({ ...s, log: [...s.log.slice(-(MAX_LOG - 1)), { at: Date.now(), text }] }));
  }, []);

  const handleEvent = useCallback(
    (e: BandEvent) => {
      switch (e.type) {
        case 'log':
          addLog(`${e.direction === 'rx' ? '←' : '→'} ${e.service} ${e.hex.length > 96 ? `${e.hex.slice(0, 96)}… (${e.hex.length / 2} B)` : e.hex}`);
          break;
        case 'handshake':
          addLog(`handshake OK, transport MTU ${e.transportMtu}`);
          patch({ setup: 'info' });
          break;
        case 'firmware':
          patch({ firmware: e.version, setup: 'device' });
          break;
        case 'time-set':
          addLog('time and time zone set on the band');
          break;
        case 'setup-complete':
          patch({ setup: 'ready' });
          break;
        case 'battery':
          patch({ battery: e.battery });
          break;
        case 'health-ready':
          patch({ healthReady: true });
          addLog(`health channel ready (protocol ${e.protocol ?? '?'})`);
          break;
        case 'health-request-accepted':
          addLog(`band accepted health request #${e.sequence}`);
          break;
        case 'health-data':
          addLog(`health data type ${e.dataType ?? '?'} (${e.bytes} B)`);
          break;
        case 'steps':
          patch({ stepsToday: totalSteps(e.all, startOfToday()), lastSyncAt: Date.now() });
          break;
        case 'error':
          addLog(`error: ${e.message}`);
          break;
      }
    },
    [addLog, patch],
  );

  /** Send BandSession's writes in order and turn its events into screen state. */
  const apply = useCallback(
    (out: Output) => {
      for (const w of out.writes) {
        const frame: Bytes = w;
        writeChain.current = writeChain.current
          .then(() => Fit3Ble?.write(hex(frame)))
          .catch((e: unknown) => addLog(`write failed: ${String(e)}`));
      }
      for (const e of out.events) handleEvent(e);
    },
    [addLog, handleEvent],
  );

  useEffect(() => {
    const ble = Fit3Ble;
    if (!ble) return;
    const subs = [
      ble.addListener('onBluetooth', ({ state: bluetooth }) => patch({ bluetooth })),
      ble.addListener('onDevice', (device) =>
        setState((s) => ({
          ...s,
          devices: [...s.devices.filter((d) => d.id !== device.id), device].sort((a, b) => b.rssi - a.rssi),
        })),
      ),
      ble.addListener('onConnection', (c) => {
        const message = 'message' in c ? c.message ?? null : null;
        addLog(`connection: ${c.state}${message ? ` (${message})` : ''}`);
        if (c.state === 'ready') {
          // A fresh session per connection; the band starts with its handshake.
          session.current = new BandSession(clock);
          writeChain.current = Promise.resolve();
          patch({ connection: 'ready', message: null, setup: 'waiting-handshake', scanning: false });
          addLog(`ready (max write ${c.maxWriteWithResponse} B)`);
        } else if (c.state === 'disconnected' || c.state === 'failed') {
          session.current = null;
          patch({ connection: c.state, message, setup: null, healthReady: false });
        } else if (c.state === 'write-error') {
          // One refused write doesn't end the link: keep the connected controls, show why.
          patch({ message });
        } else {
          patch({ connection: c.state, message });
        }
      }),
      ble.addListener('onData', ({ hex: h }) => {
        const s = session.current;
        if (!s) return;
        try {
          apply(s.onNotification(fromHex(h)));
        } catch (err) {
          addLog(`decode error: ${String(err)}`);
        }
      }),
    ];
    ble.bluetoothState().then((bluetooth) => patch({ bluetooth })).catch(() => {});
    return () => subs.forEach((sub) => sub.remove());
  }, [addLog, apply, patch]);

  const run = (fn: (s: BandSession) => Output) => {
    const s = session.current;
    if (!s) return addLog('not connected');
    apply(fn(s));
  };

  return {
    state,
    scan: () => {
      patch({ devices: [], scanning: true, message: null });
      Fit3Ble?.startScan().catch((e) => addLog(`scan failed: ${String(e)}`));
    },
    stopScan: () => {
      patch({ scanning: false });
      Fit3Ble?.stopScan().catch(() => {});
    },
    connect: (id: string) => Fit3Ble?.connect(id).catch((e) => addLog(`connect failed: ${String(e)}`)),
    disconnect: () => Fit3Ble?.disconnect().catch(() => {}),
    syncTime: () => run((s) => s.syncTime()),
    readBattery: () => run((s) => s.requestBattery()),
    readSteps: () => run((s) => s.requestHealthData()),
    logText: () => state.log.map((l) => `${new Date(l.at).toISOString()} ${l.text}`).join('\n'),
  };
}
