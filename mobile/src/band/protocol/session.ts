/**
 * BandSession: the whole Fit3 conversation as a pure state machine.
 * Feed it every notification from the band; it returns the raw writes to send
 * (in order) and events for the UI. No timers, no Bluetooth, no React, so it
 * can be tested on any PC. The flow matches the PC test that worked against the
 * owner's band (tools/fit3-pc/fit3_pc_test.py, dev-cycles/cycle-01 run 3/4):
 *
 *   handshake → WatchInfo → DeviceStatus → InitSettings (time) → UserAgreement
 *   → battery → health probe → (band: GM + wearable capability) → REQUEST_DATA
 *   → band pushes SYNC_DATA (steps etc.), which we acknowledge.
 */
import { type Bytes, hex } from './bytes';
import {
  bandRequestDataAck,
  capabilitySequence,
  gmCapabilityResponse,
  healthProbe,
  HealthCommand,
  LargeDataReceiver,
  mergeStepIntervals,
  parseGmRequest,
  parseHeader,
  parseStepIntervals,
  requestDataAccepted,
  requestDataRequest,
  type StepInterval,
  syncDataAck,
  wearableCapabilityResponse,
} from './health';
import {
  type Battery,
  batteryRequest,
  deviceStatusRequest,
  findFirmware,
  initSettingsRequest,
  LOCALE_EN,
  oobeResponseId,
  parseBattery,
  Service,
  mediaChangedReply,
  mediaChangedState,
  serviceName,
  userAgreementRequest,
  watchInfoRequest,
} from './messages';
import {
  CallState,
  callContact,
  callEnable,
  callState,
  encodeNotification,
  isNotificationCapabilityReply,
  missedCall,
  type NotificationInput,
  notificationCapabilityRequest,
  parseNotificationAck,
} from './alerts';
import { type BandSettings, encodeSettingChange, fullSettingsRequest, parseSettingsReply, readBackRequest, type SettingChange } from './settings';
import { allFacesRequest, installedFacesRequest, parseFaceSelection, parseFacesReply, selectFaceRequest, type WatchFace } from './faces';
import { parseTiles, setTilesRequest, type TileLayout, tilesRequest } from './tiles';
import { type WeatherForecast, weatherRequestKind, weatherResponse } from './weather';
import {
  appCountResponse,
  appInfoResponse,
  capabilityResponse,
  MediaRequest,
  mediaRequestId,
  metadataResponse,
  parseRemoteControl,
  parseVolumeControl,
  Playback,
  playbackStateResponse,
  type RemoteAction,
  type VolumeCommand,
  volumeInfoResponse,
} from './media';
import { type ActivityGoals, DEFAULT_BAND_CALORIES, goalObservations, goalsRequest, goalsResult, validGoals } from './goals';
import { parseSleepEpisodes, parseSleepStages, type SleepEpisode, type SleepStageRecord } from './sleep';
import { parseVitals, type VitalSample } from './vitals';
import { decodeFrame, encodeMessage, handshakeMtu, handshakeReply, isHandshakeRequest, Reassembler } from './sap';

export type SetupStage = 'waiting-handshake' | 'info' | 'device' | 'settings' | 'agreement' | 'ready';

export type BandEvent =
  | { type: 'handshake'; transportMtu: number }
  | { type: 'firmware'; version: string | null }
  | { type: 'time-set' }
  | { type: 'setup-complete' }
  | { type: 'battery'; battery: Battery }
  | { type: 'health-ready'; protocol: number | null }
  | { type: 'health-request-accepted'; sequence: number }
  | { type: 'steps'; intervals: StepInterval[]; all: StepInterval[] }
  | { type: 'health-data'; dataType: number | null; bytes: number }
  | {
      type: 'health-records';
      /** Pass to confirmRecords() once saved (ackAfterSave mode). */
      batch: number;
      dataType: number | null;
      steps: StepInterval[];
      vitals: VitalSample[];
      sleepEpisodes: SleepEpisode[];
      sleepStages: SleepStageRecord[];
    }
  | { type: 'log'; direction: 'rx' | 'tx'; service: string; hex: string }
  | { type: 'notification-ack'; seq: number; accepted: boolean }
  // Cycle 7: band settings, watch faces, goals
  | { type: 'settings'; settings: BandSettings }
  | { type: 'faces'; faces: WatchFace[] }
  | { type: 'face-selected'; wireId: number; changed: boolean }
  | { type: 'goals-result'; accepted: boolean }
  | { type: 'band-goals'; goals: Partial<ActivityGoals> }
  // Cycle 8
  | { type: 'tiles'; tiles: TileLayout }
  | { type: 'weather-request'; kind: 0 | 1 }
  | { type: 'find-phone'; ringing: boolean }
  | { type: 'media-remote'; action: RemoteAction }
  /** The band's music screen opened (1/2) or closed (0): a good moment to refresh playing/paused. */
  | { type: 'media-screen'; state: number }
  | { type: 'media-volume'; command: VolumeCommand }
  | { type: 'error'; message: string };

export type Output = { writes: Bytes[]; events: BandEvent[] };

/** A notification to show on the band; the session adds the sequence number and time. */
export type OutgoingNotification = Omit<NotificationInput, 'seq' | 'millis'>;
const MAX_QUEUED = 20;
const QUEUE_MS = 2 * 60_000;

export type Clock = { nowMs: () => number; utcOffsetSeconds: () => number };

export type SessionOptions = {
  /** Hold each SYNC_DATA ack until confirmRecords(batch): the band only forgets data we've saved. */
  ackAfterSave: boolean;
  /** Tell the band call alerts are on (default) or off, matching Settings (BUG-007). */
  callAlerts?: boolean;
};

export class BandSession {
  private mtu = 500;
  private stage: SetupStage = 'waiting-handshake';
  private reasm = new Reassembler();
  private large = new LargeDataReceiver();
  private steps = new Map<number, StepInterval>();
  private healthSequence: number;
  private healthRequested = false;
  private healthProtocol: number | null = null;
  private healthReadyAnnounced = false;
  private nextBatch = 1;
  private notificationsReady = false;
  private callAlertsOn: boolean;
  private notificationSeq = 0;
  private notificationQueue: { at: number; n: OutgoingNotification }[] = [];
  private pendingAcks = new Map<number, Bytes>();
  /** Music (D-108): whether other audio plays on the iPhone, and whether the band knows our player. */
  private musicPlaying = false;
  /** iPhone volume on the band's 0..16 scale, set by the app (D-110). */
  private phoneVolume = 8;
  private playerAnnounced = false;
  private settings: BandSettings = {};
  private bandGoals: Partial<ActivityGoals> = {};
  private pendingGoals: { goals: Omit<ActivityGoals, 'calories'>; uuid: string; updatedMs: number } | null = null;
  private goalsSequence: number | null = null;
  private triedInstalledFaces = false;

  constructor(
    private readonly clock: Clock,
    private readonly localeId = LOCALE_EN,
    private readonly options: SessionOptions = { ackAfterSave: false },
  ) {
    this.healthSequence = (Math.floor(clock.nowMs() / 1000) & 0x7fff) || 1;
    this.callAlertsOn = options.callAlerts ?? true;
  }

  get setupStage(): SetupStage {
    return this.stage;
  }

  get transportMtu(): number {
    return this.mtu;
  }

  /** All step intervals received this session, one per start minute. */
  get stepIntervals(): StepInterval[] {
    return [...this.steps.values()].sort((a, b) => a.startMs - b.startMs);
  }

  /** Call for every notification from the band's notify characteristic. */
  onNotification(data: Bytes): Output {
    const out: Output = { writes: [], events: [] };
    if (isHandshakeRequest(data)) {
      this.mtu = handshakeMtu(data);
      if (this.mtu < 15 || this.mtu > 500) this.mtu = 500;
      out.writes.push(handshakeReply(data));
      out.events.push({ type: 'handshake', transportMtu: this.mtu });
      this.reasm.reset();
      this.large.reset();
      this.stage = 'info';
      this.send(out, Service.oobe, watchInfoRequest);
      return out;
    }
    let fragment;
    try {
      fragment = decodeFrame(data);
    } catch (e) {
      out.events.push({ type: 'error', message: `bad frame (${(e as Error).message}): ${hex(data)}` });
      return out;
    }
    const whole = this.reasm.push(fragment);
    if (!whole) return out;
    out.events.push({ type: 'log', direction: 'rx', service: serviceName(whole.service), hex: hex(whole.message) });
    if (whole.service === Service.oobe) this.onOobe(out, whole.message);
    else if (whole.service === Service.settings) this.onSettings(out, whole.message);
    else if (whole.service === Service.health) this.onHealth(out, whole.message);
    else if (whole.service === Service.notifications) this.onNotifications(out, whole.message);
    else if (whole.service === Service.watchFace) this.onFaces(out, whole.message);
    else if (whole.service === Service.weather) {
      const kind = weatherRequestKind(whole.message);
      if (kind !== null) out.events.push({ type: 'weather-request', kind });
    } else if (whole.service === Service.widgets) {
      const tiles = parseTiles(whole.message);
      if (tiles) out.events.push({ type: 'tiles', tiles });
    }
    else if (whole.service === Service.media) this.onMedia(out, whole.message);
    else if (whole.service === Service.findPhone) {
      // Band → Find My Phone: 00 start, 01 stop (owner's test, D-106).
      if (whole.message.length >= 1 && whole.message[0] <= 1) out.events.push({ type: 'find-phone', ringing: whole.message[0] === 0 });
    }
    return out;
  }

  /** Records of `batch` are saved: send the band its ack (ackAfterSave mode). Safe to call twice. */
  confirmRecords(batch: number): Output {
    const out: Output = { writes: [], events: [] };
    const ack = this.pendingAcks.get(batch);
    if (ack) {
      this.pendingAcks.delete(batch);
      this.send(out, Service.health, ack);
    }
    return out;
  }

  // ------------------------------------------------------------- alerts (Cycle 5)

  /** Show a notification on the band. Waits (up to 2 min, 20 items) until the band is ready for them. */
  sendNotification(n: OutgoingNotification): Output {
    const out: Output = { writes: [], events: [] };
    this.notificationQueue = [...this.notificationQueue.slice(-(MAX_QUEUED - 1)), { at: this.clock.nowMs(), n }];
    if (this.notificationsReady) this.flushNotifications(out);
    return out;
  }

  /** No capability reply in time: send anyway (Fit3Bridge does the same after 3 tries). */
  notificationsTimeout(): Output {
    const out: Output = { writes: [], events: [] };
    this.notificationsReady = true;
    this.flushNotifications(out);
    return out;
  }

  /** Settings switch: tell the band whether call alerts are on. */
  setCallAlerts(on: boolean): Output {
    const out: Output = { writes: [], events: [] };
    this.callAlertsOn = on;
    this.send(out, Service.call, callEnable(on));
    return out;
  }

  callRinging(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.call, callEnable(true));
    this.send(out, Service.call, callContact({ name: 'Incoming call', number: '', millis: this.clock.nowMs() }));
    this.send(out, Service.call, callState(CallState.ringing));
    return out;
  }

  callAnswered(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.call, callState(CallState.answered));
    return out;
  }

  callEnded(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.call, callState(CallState.ended));
    return out;
  }

  callMissed(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.call, missedCall({ name: 'Missed call', number: '', millis: this.clock.nowMs() }));
    return out;
  }

  private onNotifications(out: Output, message: Bytes): void {
    if (isNotificationCapabilityReply(message)) {
      this.notificationsReady = true;
      this.flushNotifications(out);
      return;
    }
    const ack = parseNotificationAck(message);
    if (ack) out.events.push({ type: 'notification-ack', ...ack });
  }

  private flushNotifications(out: Output): void {
    const fresh = this.notificationQueue.filter((q) => this.clock.nowMs() - q.at <= QUEUE_MS);
    this.notificationQueue = [];
    for (const { n } of fresh) {
      this.notificationSeq = this.notificationSeq >= 0x7ffffffe ? 1 : this.notificationSeq + 1;
      this.send(out, Service.notifications, encodeNotification({ ...n, seq: this.notificationSeq, millis: this.clock.nowMs() }));
    }
  }

  // ------------------------------------------------- settings, faces, goals (Cycle 7)

  /** What the band last reported (empty until its settings reply arrives). */
  get bandSettings(): BandSettings {
    return { ...this.settings };
  }

  requestSettings(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.settings, fullSettingsRequest);
    return out;
  }

  /** Change one setting, then ask for it back so the screen shows the band's real value. */
  changeSetting(change: SettingChange): Output {
    const out: Output = { writes: [], events: [] };
    let bytes: Bytes;
    try {
      bytes = encodeSettingChange(change);
    } catch (e) {
      out.events.push({ type: 'error', message: `Setting not sent: ${(e as Error).message}` });
      return out;
    }
    this.send(out, Service.settings, bytes);
    const readBack = readBackRequest(change.key);
    if (readBack) this.send(out, Service.settings, readBack);
    return out;
  }

  requestFaces(): Output {
    const out: Output = { writes: [], events: [] };
    this.triedInstalledFaces = false;
    this.send(out, Service.watchFace, allFacesRequest);
    return out;
  }

  selectFace(face: Pick<WatchFace, 'wireId' | 'style'>): Output {
    const out: Output = { writes: [], events: [] };
    const bytes = selectFaceRequest(face);
    if (!bytes) out.events.push({ type: 'error', message: 'Choose this face on the band (touch and hold the watch face).' });
    else this.send(out, Service.watchFace, bytes);
    return out;
  }

  /**
   * Set the band's step and active-minute goals (D-080). Calories stay as the band reported them
   * (or the band's default). Waits for the health channel if it isn't ready yet.
   */
  setGoals(goals: Omit<ActivityGoals, 'calories'>, uuid: string, updatedMs: number): Output {
    const out: Output = { writes: [], events: [] };
    if (!validGoals({ ...goals, calories: DEFAULT_BAND_CALORIES })) {
      out.events.push({ type: 'error', message: 'Goals out of the band\'s range (steps 1,000–50,000, active 30–360 min).' });
      return out;
    }
    this.pendingGoals = { goals, uuid, updatedMs };
    if (this.healthReadyAnnounced) this.sendGoals(out);
    return out;
  }

  /** Send the weather (answer to the band's request, or after setup). */
  sendWeather(forecast: WeatherForecast): Output {
    const out: Output = { writes: [], events: [] };
    let bytes: Bytes;
    try {
      bytes = weatherResponse(forecast);
    } catch (e) {
      out.events.push({ type: 'error', message: `Weather not sent: ${(e as Error).message}` });
      return out;
    }
    this.send(out, Service.weather, bytes);
    return out;
  }

  /** The iPhone's "something is playing" changed: tell the band's music screen. */
  setMusicPlaying(playing: boolean): Output {
    const out: Output = { writes: [], events: [] };
    if (playing === this.musicPlaying) return out;
    this.musicPlaying = playing;
    if (this.playerAnnounced) this.send(out, Service.media, playbackStateResponse(playing ? Playback.playing : Playback.paused));
    return out;
  }

  /** The iPhone's volume (0..16) for the band's sound slider; `force` re-sends it after a slider move. */
  setPhoneVolume(step: number, force = false): Output {
    const out: Output = { writes: [], events: [] };
    const v = Math.min(16, Math.max(0, Math.round(step)));
    if (v === this.phoneVolume && !force) return out;
    this.phoneVolume = v;
    if (this.playerAnnounced) this.send(out, Service.media, volumeInfoResponse(v));
    return out;
  }

  private onMedia(out: Output, m: Bytes): void {
    const id = mediaRequestId(m);
    const playback = () => playbackStateResponse(this.musicPlaying ? Playback.playing : Playback.paused);
    if (id === MediaRequest.mediaChanged) {
      const state = mediaChangedState(m);
      if (state !== null) {
        this.send(out, Service.media, mediaChangedReply(state));
        out.events.push({ type: 'media-screen', state });
      }
      if (!this.playerAnnounced) {
        this.playerAnnounced = true;
        this.send(out, Service.media, appCountResponse());
        this.send(out, Service.media, metadataResponse());
        this.send(out, Service.media, playback());
      }
    } else if (id === MediaRequest.metadata) this.send(out, Service.media, metadataResponse());
    else if (id === MediaRequest.playbackState) this.send(out, Service.media, playback());
    else if (id === MediaRequest.capability) this.send(out, Service.media, capabilityResponse());
    else if (id === MediaRequest.volumeInfo) this.send(out, Service.media, volumeInfoResponse(this.phoneVolume));
    else if (id === MediaRequest.volumeControl) {
      const command = parseVolumeControl(m);
      if (command) out.events.push({ type: 'media-volume', command });
    }
    else if (id === MediaRequest.appInfo) this.send(out, Service.media, appInfoResponse());
    else if (id === MediaRequest.remoteControl) {
      const action = parseRemoteControl(m);
      if (action) out.events.push({ type: 'media-remote', action });
    }
  }

  /** Ask the band for its tiles (it also sends them by itself at every connection). */
  requestTiles(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.widgets, tilesRequest);
    return out;
  }

  /** Show `shown` tiles in that order, hide the rest; then read the list back. */
  setTiles(layout: TileLayout): Output {
    const out: Output = { writes: [], events: [] };
    let bytes: Bytes;
    try {
      bytes = setTilesRequest(layout);
    } catch (e) {
      out.events.push({ type: 'error', message: `Tiles not sent: ${(e as Error).message}` });
      return out;
    }
    this.send(out, Service.widgets, bytes);
    this.send(out, Service.widgets, tilesRequest);
    return out;
  }

  /** Find my band (D-078): ring like an incoming call until stopFindBand(). */
  findBand(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.call, callEnable(true));
    this.send(out, Service.call, callContact({ name: 'Find my band', number: '', millis: this.clock.nowMs() }));
    this.send(out, Service.call, callState(CallState.ringing));
    return out;
  }

  stopFindBand(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.call, callState(CallState.ended));
    if (!this.callAlertsOn) this.send(out, Service.call, callEnable(false));
    return out;
  }

  /** Send the phone's time and time zone again. */
  syncTime(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.oobe, this.initSettings());
    return out;
  }

  requestBattery(): Output {
    const out: Output = { writes: [], events: [] };
    this.send(out, Service.settings, batteryRequest);
    return out;
  }

  /**
   * Ask the band for its health data. Data requests go out only after the capability
   * exchange; until then, (re)send the probe, since a lost probe would otherwise stall it.
   */
  requestHealthData(): Output {
    const out: Output = { writes: [], events: [] };
    if (this.healthReadyAnnounced) {
      this.sendRequestData(out);
      return out;
    }
    if (this.healthRequested) {
      out.events.push({
        type: 'error',
        message: 'Health channel not ready yet; asked the band again. Try Get steps in a few seconds.',
      });
    }
    this.healthRequested = true;
    this.send(out, Service.health, healthProbe);
    return out;
  }

  // --------------------------------------------------------------- handlers

  private onOobe(out: Output, message: Bytes): void {
    const id = oobeResponseId(message);
    if (this.stage === 'info' && id === 1) {
      out.events.push({ type: 'firmware', version: findFirmware(message) });
      this.stage = 'device';
      this.send(out, Service.oobe, deviceStatusRequest);
    } else if (this.stage === 'device' && id === 2) {
      this.stage = 'settings';
      this.send(out, Service.oobe, this.initSettings());
    } else if (id === 3) {
      out.events.push({ type: 'time-set' });
      if (this.stage === 'settings') {
        this.stage = 'agreement';
        this.send(out, Service.oobe, userAgreementRequest);
      }
    } else if (this.stage === 'agreement' && id === 4) {
      this.stage = 'ready';
      out.events.push({ type: 'setup-complete' });
      this.send(out, Service.settings, batteryRequest);
      this.healthRequested = true;
      this.send(out, Service.health, healthProbe);
      // Alerts (Cycle 5): the band must answer the notification capability request before notifications.
      this.send(out, Service.notifications, notificationCapabilityRequest);
      this.send(out, Service.call, callEnable(this.callAlertsOn));
      // Cycle 7: the band's current settings for the Band tab.
      this.send(out, Service.settings, fullSettingsRequest);
    }
  }

  private onSettings(out: Output, message: Bytes): void {
    const battery = parseBattery(message);
    if (battery) {
      out.events.push({ type: 'battery', battery });
      return;
    }
    const changed = parseSettingsReply(message);
    if (changed && Object.keys(changed).length > 0) {
      this.settings = { ...this.settings, ...changed };
      out.events.push({ type: 'settings', settings: { ...this.settings } });
    }
  }

  private onFaces(out: Output, message: Bytes): void {
    const faces = parseFacesReply(message);
    if (faces) {
      out.events.push({ type: 'faces', faces });
      return;
    }
    const sel = parseFaceSelection(message);
    if (sel) {
      out.events.push({ type: 'face-selected', wireId: sel.wireId, changed: sel.changed });
      return;
    }
    // Some firmware answers "all faces" with an error: ask for the installed list once instead (Fit3Bridge).
    if ((message[0] & 0x3f) === 0 && !this.triedInstalledFaces) {
      this.triedInstalledFaces = true;
      this.send(out, Service.watchFace, installedFacesRequest);
    }
  }

  private onHealth(out: Output, raw: Bytes): void {
    let message = raw;
    const chunk = this.large.accept(raw);
    if (chunk) {
      if (chunk.ack) this.send(out, Service.health, chunk.ack);
      if (!chunk.payload) return;
      message = chunk.payload;
    }
    const h = parseHeader(message);
    if (!h) return;
    if (h.isRequest && h.id === HealthCommand.gmCapability) {
      const gm = parseGmRequest(message);
      if (gm) {
        this.healthProtocol = gm.protocol;
        this.send(out, Service.health, gmCapabilityResponse(gm.sequence, gm.protocol));
      }
    } else if (h.isRequest && h.id === HealthCommand.wearableCapability) {
      const seq = capabilitySequence(message);
      if (seq !== null) {
        this.send(out, Service.health, wearableCapabilityResponse(seq));
        if (!this.healthReadyAnnounced) {
          this.healthReadyAnnounced = true;
          out.events.push({ type: 'health-ready', protocol: this.healthProtocol });
          this.sendRequestData(out);
          if (this.pendingGoals) this.sendGoals(out);
        }
      }
    } else if (h.isRequest && h.id === HealthCommand.checkStatus) {
      this.send(out, Service.health, Uint8Array.of(0x41));
    } else if (h.isRequest && h.id === HealthCommand.requestData) {
      const ack = bandRequestDataAck(message);
      if (ack) this.send(out, Service.health, ack);
    } else if (h.isRequest && h.id === HealthCommand.wearableMessage) {
      this.send(out, Service.health, Uint8Array.of(0x44));
    } else if (h.isRequest && h.id === HealthCommand.syncData) {
      const dataType = message.length > 5 ? message[5] : null;
      out.events.push({ type: 'health-data', dataType, bytes: message.length });
      const goals = goalObservations(message);
      if (Object.keys(goals).length > 0) {
        this.bandGoals = { ...this.bandGoals, ...goals };
        out.events.push({ type: 'band-goals', goals: { ...this.bandGoals } });
      }
      const intervals = parseStepIntervals(message);
      if (intervals) {
        this.steps = mergeStepIntervals(this.steps, intervals);
        out.events.push({ type: 'steps', intervals, all: this.stepIntervals });
      }
      const batch = this.nextBatch++;
      out.events.push({
        type: 'health-records',
        batch,
        dataType,
        steps: intervals ?? [],
        vitals: dataType === 16 ? [] : parseVitals(message) ?? [],
        sleepEpisodes: parseSleepEpisodes(message) ?? [],
        sleepStages: parseSleepStages(message) ?? [],
      });
      const ack = syncDataAck(message);
      if (ack && this.options.ackAfterSave) this.pendingAcks.set(batch, ack);
      else if (ack) this.send(out, Service.health, ack);
    } else if (this.goalsSequence !== null && goalsResult(message, this.goalsSequence) !== null) {
      out.events.push({ type: 'goals-result', accepted: goalsResult(message, this.goalsSequence) === true });
      this.goalsSequence = null;
    } else {
      const accepted = requestDataAccepted(message);
      if (accepted !== null) out.events.push({ type: 'health-request-accepted', sequence: accepted });
    }
  }

  // ---------------------------------------------------------------- helpers

  private sendGoals(out: Output): void {
    const p = this.pendingGoals;
    if (!p) return;
    this.pendingGoals = null;
    this.healthSequence = (this.healthSequence % 0xffff) + 1;
    this.goalsSequence = this.healthSequence;
    const calories = this.bandGoals.calories ?? DEFAULT_BAND_CALORIES;
    this.send(
      out,
      Service.health,
      goalsRequest({
        sequence: this.goalsSequence,
        goals: { ...p.goals, calories },
        updatedMs: p.updatedMs,
        offsetMs: this.clock.utcOffsetSeconds() * 1000,
        uuid: p.uuid,
      }),
    );
  }

  private sendRequestData(out: Output): void {
    this.healthSequence = (this.healthSequence % 0xffff) + 1;
    this.send(out, Service.health, requestDataRequest(this.healthSequence, this.clock.nowMs()));
  }

  private initSettings(): Bytes {
    return initSettingsRequest({
      epochSeconds: Math.floor(this.clock.nowMs() / 1000),
      utcOffsetSeconds: this.clock.utcOffsetSeconds(),
      localeId: this.localeId,
    });
  }

  private send(out: Output, service: number, message: Bytes): void {
    // Privacy: notification frames carry message text and weather frames the place and time zone; the log
    // (which can be shared) shows only the header and the length (security reviews, Cycles 5 and 8).
    const shown = (service === Service.notifications || service === Service.weather) && message.length > 4 ? `${hex(message.subarray(0, 2))}…(${message.length} B, text hidden)` : hex(message);
    out.events.push({ type: 'log', direction: 'tx', service: serviceName(service), hex: shown });
    out.writes.push(...encodeMessage(service, message, this.mtu));
  }
}
