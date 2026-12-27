/**
 * useBandLink: connects the native Fit3Ble transport (Swift) to BandSession (TypeScript).
 * Native side moves bytes; BandSession decides what to send (decision D-025).
 * Feature doc: .claude/features/band-connection.md
 */
import { createContext, createElement, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import Fit3Ble, { type BluetoothState, type ConnectionEvent, type Fit3Device, type ShortcutRequest } from '../../modules/fit3-ble';
import { type Bytes, fromHex, hex } from './protocol/bytes';
import { totalSteps } from './protocol/health';
import { type Battery } from './protocol/messages';
import { BandApp } from './protocol/alerts';
import { VOLUME_STEPS, type VolumeCommand, volumeTarget } from './protocol/media';
import { type BandEvent, BandSession, type OutgoingNotification, type Output, type SetupStage } from './protocol/session';
import { type BandSettings, type SettingChange } from './protocol/settings';
import { type WatchFace } from './protocol/faces';
import { type TileLayout } from './protocol/tiles';
import { runSettingsTest } from './settings-test';
import { alertDecision, type AlertPrefs, type AlertSource, DEFAULT_ALERT_PREFS, loadAlertPrefs, saveAlertPrefs } from './alert-filter';
import { GOALS, loadGoals } from '../health/goals';
import { cachedForecast, forecastForBand, type WeatherStatus } from '../weather/weather-service';
import type { WeatherForecast } from './protocol/weather';
import { BackgroundCounter, shouldBackgroundSync } from '../health/bg-counter';
import { addActivity, getSetting, type HealthDb, saveRecords, setSetting } from '../health/store';

export type LogLine = { at: number; text: string };

/** The band the app reconnects to by itself (D-046). Its id is the iPhone's id for the band, kept on the phone. */
export type RememberedBand = { id: string; name: string };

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
  /** Goes up each time health records are saved: screens reload from the store. */
  savedVersion: number;
  remembered: RememberedBand | null;
  log: LogLine[];
  /** Cycle 7: what the band last reported (empty until its reply). */
  bandSettings: BandSettings;
  faces: WatchFace[] | null;
  /** The band's tiles (Cycle 8), remembered for offline. */
  tiles: TileLayout | null;
  /** The last forecast sent to (or ready for) the band, and why a fresh one couldn't be had. */
  weather: WeatherForecast | null;
  weatherStatus: WeatherStatus | null;
  /** Find my phone (D-106): the iPhone is ringing because the band asked. */
  findingPhone: boolean;
  findingBand: boolean;
  settingsTestRunning: boolean;
  alertPrefs: AlertPrefs;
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
  savedVersion: 0,
  remembered: null,
  log: [],
  bandSettings: {},
  faces: null,
  tiles: null,
  weather: null,
  weatherStatus: null,
  findingPhone: false,
  findingBand: false,
  settingsTestRunning: false,
  alertPrefs: DEFAULT_ALERT_PREFS,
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

/** With a database, health records are saved before the band gets its ack (D-036). */
function logLine(e: Extract<BandEvent, { type: 'log' }>): string {
  const body = e.hex.length > 96 ? `${e.hex.slice(0, 96)}… (${e.hex.length / 2} B)` : e.hex;
  return `${e.direction === 'rx' ? '←' : '→'} ${e.service} ${body}`;
}

export function useBandLink(db: HealthDb | null = null) {
  const [state, setState] = useState<BandLinkState>(() => initial(Fit3Ble !== null));
  const session = useRef<BandSession | null>(null);
  const writeChain = useRef<Promise<void>>(Promise.resolve());
  /** The Settings call-alerts switch, for new sessions (BUG-007). */
  const callAlertsRef = useRef(true);
  /** The band we asked to connect to: remembered once it's ready. */
  const target = useRef<RememberedBand | null>(null);

  // Background activity counter (Cycle 4, src/health/bg-counter.ts): counts in memory while the app is
  // in iOS's 'background' state and writes every 20 messages, on each new hour, when the app comes
  // back, and when the provider goes away, so a killed app loses little and counting costs ~nothing.
  const counter = useRef(new BackgroundCounter());
  const flushActivity = useCallback(() => {
    counter.current.checkpoint(Date.now());
    const rows = counter.current.take();
    if (!db) return;
    for (const r of rows) addActivity(db, r.hourMs, r).catch(() => {});
  }, [db]);
  const countMessage = useCallback(() => {
    const now = Date.now();
    counter.current.message(now);
    if (counter.current.shouldFlush(now)) flushActivity();
  }, [flushActivity]);
  /** When the last health sync happened (any trigger), for background sync (D-065). */
  const lastHealthSync = useRef(0);
  const healthReadyRef = useRef(false);
  /** Band events awaited by the Settings test (Cycle 7). */
  const waiters = useRef(new Set<(e: BandEvent) => boolean>());
  const findTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Forget what we knew about a band (its settings, faces, which goals it has): a new band starts fresh. */
  const clearBandData = useCallback(async () => {
    setState((st) => ({ ...st, bandSettings: {}, faces: null, tiles: null }));
    if (!db) return;
    await Promise.all(
      ['band.settings', 'band.faces', 'band.tiles', 'goals.bandSent'].map((k) => setSetting(db, k, null)),
    );
  }, [db]);
  /** Goals waiting for the band's answer, as "steps/minutes" (D-080). */
  const goalsInFlight = useRef<string | null>(null);
  const syncGoalsRef = useRef<() => void>(() => {});
  /** Find my phone (D-106) and the music experiment (D-108), set up below once `apply` exists. */
  const phoneRingRef = useRef<(on: boolean) => void>(() => {});
  const musicCommandRef = useRef<(action: 'stop' | 'playPause' | 'previous' | 'next') => void>(() => {});
  const musicStateRef = useRef<() => void>(() => {});
  const volumeRef = useRef<(cmd: VolumeCommand) => void>(() => {});
  /** The band's sound slider (D-110): the step we last set (the slider sends many steps quickly), level before mute, report timer. */
  const volumeStep = useRef<number | null>(null);
  const volumeBeforeMute = useRef(8);
  const volumeReport = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Fetch (or reuse) the forecast and send it to the band (D-107). */
  const sendWeatherRef = useRef<(maxAgeMs?: number) => void>(() => {});

  useEffect(() => () => flushActivity(), [flushActivity]);

  const patch = useCallback((p: Partial<BandLinkState>) => setState((s) => ({ ...s, ...p })), []);
  /** Stable (BUG-008): server sync depends on it and must not re-run on every render. */
  const dataChanged = useCallback(() => setState((st) => ({ ...st, savedVersion: st.savedVersion + 1 })), []);

  // The protocol log lives in a ref; screen state gets a copy only while someone watches it
  // (the Band tab), so other screens don't re-render for every message (golden rule 10).
  const logRef = useRef<LogLine[]>([]);
  const logWatchers = useRef(0);
  const addLog = useCallback((text: string) => {
    logRef.current = [...logRef.current.slice(-(MAX_LOG - 1)), { at: Date.now(), text }];
    if (logWatchers.current > 0) setState((s) => ({ ...s, log: logRef.current }));
  }, []);
  /** Show the live log while a screen is focused; returns the function that stops it. */
  const watchLog = useCallback(() => {
    logWatchers.current += 1;
    setState((s) => ({ ...s, log: logRef.current }));
    return () => {
      logWatchers.current -= 1;
    };
  }, []);

  // Scanning stops by itself after 30 s (golden rule 10).
  const scanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopScanning = useCallback(() => {
    if (scanTimer.current) clearTimeout(scanTimer.current);
    scanTimer.current = null;
    setState((s) => ({ ...s, scanning: false }));
    Fit3Ble?.stopScan().catch(() => {});
  }, []);
  useEffect(() => () => {
    if (scanTimer.current) clearTimeout(scanTimer.current);
  }, []);

  /** Queue frames to the band, strictly in order. */
  const sendWrites = useCallback(
    (writes: Bytes[]) => {
      for (const frame of writes) {
        writeChain.current = writeChain.current
          .then(() => Fit3Ble?.write(hex(frame)))
          .catch((e: unknown) => addLog(`write failed: ${String(e)}`));
      }
    },
    [addLog],
  );

  const handleEvent = useCallback(
    (e: BandEvent) => {
      for (const w of [...waiters.current]) if (w(e)) waiters.current.delete(w);
      switch (e.type) {
        case 'log':
          addLog(logLine(e));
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
        case 'setup-complete': {
          patch({ setup: 'ready' });
          // If the band never answers the notification capability request, send anyway after 9 s
          // (Fit3Bridge: 3 tries, 3 s apart).
          const s = session.current;
          setTimeout(() => {
            if (s && s === session.current) {
              const out = s.notificationsTimeout();
              sendWrites(out.writes);
            }
          }, 9_000);
          break;
        }
        case 'battery':
          patch({ battery: e.battery });
          break;
        case 'health-ready':
          healthReadyRef.current = true;
          lastHealthSync.current = Date.now(); // the session requests data right after this
          patch({ healthReady: true });
          addLog(`health channel ready (protocol ${e.protocol ?? '?'})`);
          syncGoalsRef.current(); // goals changed while the band was away go out now (D-080)
          sendWeatherRef.current(3 * 60 * 60_000); // weather on the band without opening it first
          if (typeof Fit3Ble?.volumeLevel === 'function' && session.current) {
            // The band's sound slider starts at the iPhone's real volume (D-110).
            apply(session.current.setPhoneVolume(Fit3Ble.volumeLevel() * VOLUME_STEPS));
          }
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
        case 'health-records': {
          if (!db) break;
          const s = session.current;
          const { batch, steps, vitals, sleepEpisodes, sleepStages } = e;
          saveRecords(db, { steps, vitals, sleepEpisodes, sleepStages }, Date.now())
            .then(() => {
              // Ack only on the session that sent it; a new connection gets the data again.
              if (s && s === session.current) {
                const out = s.confirmRecords(batch);
                sendWrites(out.writes);
                for (const ev of out.events) if (ev.type === 'log') addLog(logLine(ev));
              }
              setState((st) => ({ ...st, savedVersion: st.savedVersion + 1, lastSyncAt: Date.now() }));
            })
            .catch((err: unknown) => addLog(`save failed, band will resend: ${String(err)}`));
          break;
        }
        case 'settings':
          patch({ bandSettings: e.settings });
          // Remembered so the Band settings page can show them while disconnected (D-090).
          if (db) setSetting(db, 'band.settings', JSON.stringify(e.settings)).catch(() => {});
          break;
        case 'faces':
          patch({ faces: e.faces });
          if (db) setSetting(db, 'band.faces', JSON.stringify(e.faces)).catch(() => {});
          break;
        case 'face-selected':
          addLog(`watch face ${e.changed ? 'changed to' : 'is'} #${e.wireId}`);
          setState((st) => ({ ...st, faces: st.faces?.map((f) => ({ ...f, current: f.wireId === e.wireId })) ?? null }));
          break;
        case 'weather-request':
          addLog(`band asked for weather (${e.kind === 1 ? 'refresh' : 'open'})`);
          sendWeatherRef.current(e.kind === 1 ? 15 * 60_000 : undefined);
          break;
        case 'find-phone':
          addLog(`band: find my phone ${e.ringing ? 'start' : 'stop'}`);
          phoneRingRef.current(e.ringing);
          break;
        case 'media-volume':
          volumeRef.current(e.command);
          break;
        case 'media-remote':
          musicCommandRef.current(e.action);
          break;
        case 'media-screen':
          if (e.state > 0) {
            musicStateRef.current();
            volumeStep.current = null; // read the iPhone's volume again: the side buttons may have changed it
            volumeRef.current({ action: 'set', value: null });
          }
          break;
        case 'tiles':
          patch({ tiles: e.tiles });
          if (db) setSetting(db, 'band.tiles', JSON.stringify(e.tiles)).catch(() => {});
          break;
        case 'goals-result': {
          addLog(`band ${e.accepted ? 'accepted' : 'refused'} the goals`);
          const sent = goalsInFlight.current;
          goalsInFlight.current = null;
          // Then send again if the goals changed while the band was answering.
          if (e.accepted && sent && db)
            setSetting(db, 'goals.bandSent', sent)
              .then(() => syncGoalsRef.current())
              .catch(() => {});
          break;
        }
        case 'band-goals':
          addLog(`band goals: ${JSON.stringify(e.goals)}`);
          break;
        case 'notification-ack':
          addLog(`band ${e.accepted ? 'showed' : 'refused'} notification #${e.seq}`);
          break;
        case 'error':
          addLog(`error: ${e.message}`);
          break;
      }
    },
    [addLog, patch, db, sendWrites],
  );

  /** Send BandSession's writes in order and turn its events into screen state. */
  const apply = useCallback(
    (out: Output) => {
      sendWrites(out.writes);
      for (const e of out.events) handleEvent(e);
    },
    [sendWrites, handleEvent],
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
          session.current = new BandSession(clock, undefined, { ackAfterSave: db !== null, callAlerts: callAlertsRef.current });
          writeChain.current = Promise.resolve();
          patch({ connection: 'ready', message: null, setup: 'waiting-handshake', scanning: false });
          addLog(`ready (max write ${c.maxWriteWithResponse} B)`);
          const band = target.current;
          if (band && db) {
            getSetting(db, 'band.id')
              .then((old) => (old && old !== band.id ? clearBandData() : undefined))
              .then(() => Promise.all([setSetting(db, 'band.id', band.id), setSetting(db, 'band.name', band.name)]))
              .then(() => patch({ remembered: band }))
              .catch((err: unknown) => addLog(`couldn't remember the band: ${String(err)}`));
          }
        } else if (c.state === 'disconnected' || c.state === 'failed') {
          session.current = null;
          if (findTimer.current) clearTimeout(findTimer.current);
          goalsInFlight.current = null; // the next connection sends them again if needed
          setState((st) => ({ ...st, findingBand: false }));
          healthReadyRef.current = false;
          patch({ connection: c.state, message, setup: null, healthReady: false });
        } else if (c.state === 'write-error') {
          // One refused write doesn't end the link: keep the connected controls, show why.
          patch({ message });
        } else {
          patch({ connection: c.state, message });
        }
      }),
      ble.addListener('onData', ({ hex: h }) => {
        countMessage();
        const s = session.current;
        if (!s) return;
        // Background sync (D-065): the band just woke us; ask for new data if it's been 30+ min.
        const now = Date.now();
        if (shouldBackgroundSync({ nowMs: now, lastSyncMs: lastHealthSync.current, inBackground: counter.current.active, ready: healthReadyRef.current })) {
          lastHealthSync.current = now;
          apply(s.requestHealthData());
        }
        try {
          apply(s.onNotification(fromHex(h)));
        } catch (err) {
          addLog(`decode error: ${String(err)}`);
        }
      }),
    ];
    ble.bluetoothState().then((bluetooth) => patch({ bluetooth })).catch(() => {});
    return () => subs.forEach((sub) => sub.remove());
  }, [addLog, apply, patch, db, countMessage, clearBandData]);

  // Alerts (Cycle 5): calls from CallKit and "Send to band" Shortcuts requests go to the band.
  // Shortcuts requests that arrive while the band isn't connected wait here (2 min, like the
  // session's own queue) and are sent once the band is ready (BUG-007).
  const waitingShortcuts = useRef<{ at: number; r: ShortcutRequest }[]>([]);
  /** Alert switches and quiet hours (D-081, D-092 to D-094). */
  const alertPrefs = useRef<AlertPrefs>(DEFAULT_ALERT_PREFS);
  const sendShortcuts = useCallback(() => {
    const s = session.current;
    if (!s) return;
    const now = Date.now();
    const fresh = waitingShortcuts.current.filter((w) => now - w.at <= 2 * 60_000);
    waitingShortcuts.current = [];
    for (const { r } of fresh) {
      const source: AlertSource = r.app && Object.prototype.hasOwnProperty.call(BandApp, r.app) ? r.app : 'messages';
      const decision = alertDecision(source, alertPrefs.current, new Date(), callAlertsRef.current);
      if (!decision.send) {
        addLog(`shortcut not sent (${decision.reason})`);
        continue;
      }
      const kind = BandApp[source];
      addLog(`shortcut → band: ${kind.appName}`);
      apply(s.sendNotification({ ...kind, title: r.title || kind.appName, body: r.message ?? '' }));
    }
  }, [addLog, apply]);
  const pullShortcuts = useCallback(() => {
    Fit3Ble?.takeShortcuts()
      .then((list) => {
        const now = Date.now();
        waitingShortcuts.current = [...waitingShortcuts.current, ...list.map((r) => ({ at: now, r }))].slice(-20);
        if (session.current) sendShortcuts();
        else if (list.length) addLog(`${list.length} shortcut request(s) waiting for the band`);
      })
      .catch(() => {});
  }, [addLog, sendShortcuts]);

  useEffect(() => {
    const ble = Fit3Ble;
    if (!ble) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void) => {
      const id = setTimeout(() => {
        timers.delete(id);
        fn();
      }, 2_000);
      timers.add(id);
    };
    pullShortcuts(); // requests saved while the app wasn't running
    const subs = [
      ble.addListener('onShortcut', pullShortcuts),
      ble.addListener('onRinger', ({ ringing }) => setState((st) => ({ ...st, findingPhone: ringing }))),
      ble.addListener('onCall', ({ event }) => {
        const s = session.current;
        addLog(`call: ${event}`);
        if (!s) return;
        if (event === 'ringing') apply(s.callRinging());
        // Like Fit3Bridge: after "answered", the band's call screen is cleared 2 s later (it can't
        // control the call anyway); after a missed call, the missed-call notice follows 2 s later.
        else if (event === 'answered') {
          apply(s.callAnswered());
          later(() => s === session.current && apply(s.callEnded()));
        } else if (event === 'ended') apply(s.callEnded());
        else if (event === 'missed') {
          apply(s.callEnded());
          later(() => s === session.current && apply(s.callMissed()));
        }
      }),
    ];
    return () => {
      subs.forEach((sub) => sub.remove());
      timers.forEach(clearTimeout);
    };
  }, [addLog, apply, pullShortcuts]);

  // Waiting Shortcuts requests go out once the band is ready.
  const healthReadyFlag = state.healthReady;
  useEffect(() => {
    if (healthReadyFlag) sendShortcuts();
  }, [healthReadyFlag, sendShortcuts]);

  // Apply the alert switches saved in Settings when the app starts.
  useEffect(() => {
    if (!db || !Fit3Ble) return;
    Promise.all([getSetting(db, 'alerts.calls'), getSetting(db, 'alerts.keepAlive')])
      .then(([calls, keep]) => {
        callAlertsRef.current = calls !== '0';
        Fit3Ble?.setCallAlerts(calls !== '0');
        Fit3Ble?.setKeepAlive(keep === '1');
      })
      .catch(() => {});
  }, [db]);

  // Load the remembered band once.
  useEffect(() => {
    if (!db) return;
    Promise.all([getSetting(db, 'band.id'), getSetting(db, 'band.name')])
      .then(([id, name]) => id && patch({ remembered: { id, name: name ?? 'Galaxy Fit3' } }))
      .catch(() => {});
  }, [db, patch]);

  const connectTo = useCallback(
    (band: RememberedBand) => {
      if (scanTimer.current) clearTimeout(scanTimer.current);
      scanTimer.current = null;
      target.current = band;
      Fit3Ble?.connect(band.id).catch((e) => addLog(`connect failed: ${String(e)}`));
    },
    [addLog],
  );

  // Reconnect by itself (D-046) at three moments only: the remembered band is loaded, Bluetooth
  // turns on, or the app comes back to the screen. Never as a reaction to a failure, so a refused
  // pairing can't loop (golden rule 10). iOS keeps one connect request waiting until the band is near.
  // After the user taps Disconnect, stay disconnected until they connect or pull to refresh.
  const { remembered, bluetooth, connection } = state;
  const idle = connection === 'idle' || connection === 'disconnected' || connection === 'failed';
  const idleRef = useRef(idle);
  const userStopped = useRef(false);
  useEffect(() => {
    idleRef.current = idle;
  }, [idle]);
  useEffect(() => {
    if (!remembered || bluetooth !== 'poweredOn') return;
    const tryConnect = () => {
      if (idleRef.current && !userStopped.current) connectTo(remembered);
    };
    tryConnect();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') tryConnect();
    });
    return () => sub.remove();
  }, [remembered, bluetooth, connectTo]);

  // Feed the counter: background/foreground ('inactive' is ignored) and connection changes.
  const connectedNow = connection === 'ready';
  const connectedRef = useRef(connectedNow);
  useEffect(() => {
    connectedRef.current = connectedNow;
    counter.current.connection(Date.now(), connectedNow);
  }, [connectedNow]);
  useEffect(() => {
    // iOS may launch the app straight into the background (Bluetooth restoration, a Shortcuts
    // action, keep-alive): no 'change' event comes then, so check the state now (BUG-007).
    if (AppState.currentState === 'background' && !counter.current.active) {
      counter.current.enterBackground(Date.now(), connectedRef.current);
    }
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' && !counter.current.active) {
        counter.current.enterBackground(Date.now(), connectedRef.current);
      } else if (st === 'active' && counter.current.active) {
        counter.current.enterForeground(Date.now());
        flushActivity();
      }
    });
    return () => sub.remove();
  }, [flushActivity]);

  useEffect(() => {
    if (!db) return;
    loadAlertPrefs(db)
      .then((p) => {
        alertPrefs.current = p;
        setState((st) => ({ ...st, alertPrefs: p }));
      })
      .catch(() => {});
  }, [db]);

  // The last forecast, so Today's weather tile has something before the band asks.
  useEffect(() => {
    if (!db) return;
    cachedForecast(db)
      .then((weather) => weather && setState((st) => (st.weather ? st : { ...st, weather })))
      .catch(() => {});
  }, [db]);

  // The band's last settings and faces, for the Band settings page while disconnected (D-090).
  useEffect(() => {
    if (!db) return;
    Promise.all([getSetting(db, 'band.settings'), getSetting(db, 'band.faces'), getSetting(db, 'band.tiles')])
      .then(([settings, faces, tiles]) => {
        const parsed: Partial<BandLinkState> = {};
        if (settings) parsed.bandSettings = JSON.parse(settings) as BandSettings;
        if (faces) parsed.faces = JSON.parse(faces) as WatchFace[];
        if (tiles) parsed.tiles = JSON.parse(tiles) as TileLayout;
        // Live values from a connection that's already running win over the remembered ones.
        setState((st) => ({ ...st, ...parsed, ...(Object.keys(st.bandSettings).length ? { bandSettings: st.bandSettings } : {}), ...(st.faces ? { faces: st.faces } : {}), ...(st.tiles ? { tiles: st.tiles } : {}) }));
      })
      .catch(() => {});
  }, [db]);

  const run = (fn: (s: BandSession) => Output) => {
    const s = session.current;
    if (!s) return addLog('not connected');
    apply(fn(s));
  };

  /** Resolve with the first matching band event, or null after `ms` (Settings test). */
  const waitFor = <T extends BandEvent['type']>(type: T, ms: number, match?: (e: Extract<BandEvent, { type: T }>) => boolean) =>
    new Promise<Extract<BandEvent, { type: T }> | null>((resolve) => {
      const w = (e: BandEvent) => {
        if (e.type !== type || (match && !match(e as Extract<BandEvent, { type: T }>))) return false;
        clearTimeout(timer);
        resolve(e as Extract<BandEvent, { type: T }>);
        return true;
      };
      const timer = setTimeout(() => {
        waiters.current.delete(w);
        resolve(null);
      }, ms);
      waiters.current.add(w);
    });

  /** A stable id for this phone's goal records on the band (D-080). */
  const goalsUuid = async (): Promise<string> => {
    const saved = db ? await getSetting(db, 'goals.uuid') : null;
    if (saved) return saved;
    const h = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}`;
    if (db) await setSetting(db, 'goals.uuid', id);
    return id;
  };

  /** Send the app's step and active-minute goals if the band doesn't have them yet (D-080, D-089). */
  const syncGoals = async () => {
    const s = session.current;
    if (!db || !s || !healthReadyRef.current || goalsInFlight.current) return;
    try {
      const goals = await loadGoals(db);
      const key = `${goals.steps}/${goals.activeMinutes}`;
      if ((await getSetting(db, 'goals.bandSent')) === key) return;
      const uuid = await goalsUuid();
      if (s !== session.current) return;
      goalsInFlight.current = key;
      addLog(`sending goals to the band: ${goals.steps} steps, ${goals.activeMinutes} active min`);
      apply(s.setGoals({ steps: goals.steps, activeMinutes: goals.activeMinutes }, uuid, Date.now()));
      // No answer in 15 s: allow another try on the next change or connection.
      setTimeout(() => {
        if (goalsInFlight.current === key) {
          goalsInFlight.current = null;
          syncGoalsRef.current();
        }
      }, 15_000);
    } catch (err) {
      addLog(`goals not sent: ${String(err)}`);
    }
  };
  useEffect(() => {
    phoneRingRef.current = (on: boolean) => {
      if (typeof Fit3Ble?.ringPhone !== 'function') return addLog('find my phone needs the new build');
      Fit3Ble.ringPhone(on);
      setState((st) => ({ ...st, findingPhone: on }));
    };
    // Tell the band whether something plays on the iPhone (iOS gives no song title).
    musicStateRef.current = () => {
      if (typeof Fit3Ble?.otherAudioPlaying !== 'function') return;
      const s = session.current;
      if (s) apply(s.setMusicPlaying(Fit3Ble.otherAudioPlaying()));
    };
    // The band's sound slider → iPhone volume via a hidden volume slider (D-110), then report the real level.
    volumeRef.current = (cmd) => {
      if (typeof Fit3Ble?.volumeLevel !== 'function' || typeof Fit3Ble?.setVolume !== 'function') return;
      const s = session.current;
      const current = volumeStep.current ?? Math.round(Fit3Ble.volumeLevel() * VOLUME_STEPS);
      if (cmd.action === 'muteOn' && current > 0) volumeBeforeMute.current = current;
      const target = volumeTarget(current, cmd, volumeBeforeMute.current);
      volumeStep.current = target;
      const report = () => {
        volumeReport.current = null;
        const now = session.current;
        if (typeof Fit3Ble?.volumeLevel !== 'function') return;
        const actual = Math.round(Fit3Ble.volumeLevel() * VOLUME_STEPS);
        volumeStep.current = null; // the burst is over: the next move starts from the iPhone's real volume
        if (now) apply(now.setPhoneVolume(actual, true));
      };
      if (target === current && cmd.action === 'set' && cmd.value === null) {
        if (s) apply(s.setPhoneVolume(target, true));
        return;
      }
      Fit3Ble.setVolume(target / VOLUME_STEPS)
        .then((ok) => {
          if (!ok) addLog('band volume: the iPhone did not take it (app in the background?)');
          // One report after the slider stops moving, with the volume iOS really has.
          if (volumeReport.current) clearTimeout(volumeReport.current);
          volumeReport.current = setTimeout(report, 400);
        })
        .catch((err: unknown) => addLog(`band volume failed: ${String(err)}`));
    };
    musicCommandRef.current = (action) => {
      if (typeof Fit3Ble?.mediaCommand !== 'function') return addLog('music control needs the new build');
      const ok = Fit3Ble.mediaCommand({ stop: 1, playPause: 2, next: 4, previous: 5 }[action]);
      addLog(`band music ${action}: ${ok ? 'sent to iPhone' : 'not available on this iPhone'}`);
      // The player needs a moment to react; then report playing/paused to the band.
      setTimeout(() => musicStateRef.current(), 500);
      setTimeout(() => musicStateRef.current(), 1500);
    };
  });
  useEffect(() => {
    sendWeatherRef.current = (maxAgeMs?: number) => {
      if (!db) return;
      forecastForBand(db, maxAgeMs)
        .then(({ forecast, status }) => {
          patch({ weather: forecast, weatherStatus: status });
          const s = session.current;
          if (!forecast) return addLog(`weather not sent (${status})`);
          if (s) {
            apply(s.sendWeather(forecast));
            addLog(`weather sent: ${Math.round(forecast.temperature)}°${status === 'ok' ? '' : ` (saved copy, ${status})`}`);
          }
        })
        .catch((err: unknown) => addLog(`weather failed: ${String(err)}`));
    };
  });
  useEffect(() => {
    syncGoalsRef.current = () => {
      syncGoals().catch(() => {});
    };
  });

  const stopFindBand = () => {
    if (findTimer.current) clearTimeout(findTimer.current);
    findTimer.current = null;
    patch({ findingBand: false });
    if (session.current) apply(session.current.stopFindBand());
  };

  return {
    state,
    // ------------------------------------------------ band settings (Cycle 7)
    readBandSettings: () => run((s) => s.requestSettings()),
    /** Goals changed in Settings: send them now if the band is connected, else at the next connection. */
    syncGoals: () => syncGoalsRef.current(),
    changeSetting: (c: SettingChange) => run((s) => s.changeSetting(c)),
    loadFaces: () => run((s) => s.requestFaces()),
    loadTiles: () => run((s) => s.requestTiles()),
    /** Fresh weather now (Band settings button, after allowing location). */
    refreshWeather: () => sendWeatherRef.current(0),
    setTiles: (layout: TileLayout) => run((s) => s.setTiles(layout)),
    selectFace: (f: WatchFace) => run((s) => s.selectFace(f)),
    /** Ring the band like a call (D-078); stops by itself after 30 s. */
    findBand: () => {
      if (!session.current) return addLog('find my band: band not connected');
      patch({ findingBand: true });
      apply(session.current.findBand());
      if (findTimer.current) clearTimeout(findTimer.current);
      findTimer.current = setTimeout(stopFindBand, 30_000);
    },
    stopFindBand,
    /** Stop the iPhone ringing (Find my phone) from the app. */
    stopPhoneRinging: () => phoneRingRef.current(false),
    /** Band lab: change, read back and restore every setting; results in the protocol log (D-084). */
    runSettingsTest: async () => {
      if (!session.current) return addLog('settings test: band not connected');
      if (state.settingsTestRunning) return;
      patch({ settingsTestRunning: true });
      try {
        const uuid = await goalsUuid();
        const goals = db ? await loadGoals(db) : GOALS;
        await runSettingsTest(
          { run, waitFor, log: addLog, pause: (ms) => new Promise((r) => setTimeout(r, ms)) },
          { goals: { steps: goals.steps, activeMinutes: goals.activeMinutes, uuid } },
        );
      } catch (err) {
        addLog(`TEST stopped: ${String(err)}`);
      } finally {
        patch({ settingsTestRunning: false });
      }
    },
    scan: () => {
      patch({ devices: [], scanning: true, message: null });
      Fit3Ble?.startScan().catch((e) => addLog(`scan failed: ${String(e)}`));
      if (scanTimer.current) clearTimeout(scanTimer.current);
      scanTimer.current = setTimeout(() => {
        addLog('scan stopped after 30 s');
        stopScanning();
      }, 30_000);
    },
    stopScan: stopScanning,
    watchLog,
    connect: (id: string) => {
      userStopped.current = false;
      connectTo({ id, name: state.devices.find((d) => d.id === id)?.name ?? 'Galaxy Fit3' });
    },
    /** Today's pull-to-refresh: ask for new data, or reconnect first. */
    sync: () => {
      userStopped.current = false;
      // Connected: ask for data (the session re-sends its health probe if the channel isn't ready).
      if (session.current) apply(session.current.requestHealthData());
      // Not connected, or stuck connecting: (re)issue the connect request.
      else if (state.remembered) connectTo(state.remembered);
    },
    /** Data came from somewhere else (iPad download): screens reload like after a band save. */
    dataChanged,
    /** Show a notification on the band (queued until the band is ready; dropped after 2 min). */
    notify: (n: OutgoingNotification) => {
      if (!session.current) return addLog('notification not sent: band not connected');
      apply(session.current.sendNotification(n));
    },
    testBuzz: () => {
      if (!session.current) return addLog('test not sent: band not connected');
      apply(session.current.sendNotification({ ...BandApp.test, title: 'MyTracker', body: 'Test from your iPhone' }));
    },
    /** Settings switches: store and apply (D-064). */
    setCallAlerts: (on: boolean) => {
      callAlertsRef.current = on;
      Fit3Ble?.setCallAlerts(on);
      if (session.current) apply(session.current.setCallAlerts(on));
      if (db) setSetting(db, 'alerts.calls', on ? '1' : '0').catch(() => {});
    },
    /** Settings → Alerts on the band: per-source switches and quiet hours (D-094). */
    setAlertPrefs: (p: AlertPrefs) => {
      alertPrefs.current = p;
      patch({ alertPrefs: p });
      if (db) saveAlertPrefs(db, p).catch(() => {});
    },
    setKeepAlive: (on: boolean) => {
      Fit3Ble?.setKeepAlive(on);
      if (db) setSetting(db, 'alerts.keepAlive', on ? '1' : '0').catch(() => {});
    },
    callRinging: () => run((s) => s.callRinging()),
    callAnswered: () => run((s) => s.callAnswered()),
    callEnded: () => run((s) => s.callEnded()),
    callMissed: () => run((s) => s.callMissed()),
    /** Stop reconnecting to this band (Settings). */
    forgetBand: async () => {
      target.current = null;
      if (db) await Promise.all([setSetting(db, 'band.id', null), setSetting(db, 'band.name', null)]);
      await clearBandData();
      patch({ remembered: null });
      await Fit3Ble?.disconnect().catch(() => {});
    },
    disconnect: () => {
      userStopped.current = true;
      Fit3Ble?.disconnect().catch(() => {});
    },
    syncTime: () => run((s) => s.syncTime()),
    readBattery: () => run((s) => s.requestBattery()),
    readSteps: () => run((s) => s.requestHealthData()),
    logText: () => logRef.current.map((l) => `${new Date(l.at).toISOString()} ${l.text}`).join('\n'),
  };
}

export type BandLink = ReturnType<typeof useBandLink>;

const BandContext = createContext<BandLink | null>(null);

/** One band connection shared by every screen. */
export function BandProvider({ db, children }: { db: HealthDb | null; children: ReactNode }) {
  return createElement(BandContext.Provider, { value: useBandLink(db) }, children);
}

export function useBand(): BandLink {
  const link = useContext(BandContext);
  if (!link) throw new Error('useBand must be used inside <BandProvider>');
  return link;
}
