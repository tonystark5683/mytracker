import { concat, fromHex, hex, le32 } from '../bytes';
import { Service } from '../messages';
import { decodeFrame, encodeMessage, Reassembler } from '../sap';
import { type BandEvent, BandSession, type Output } from '../session';
import { bandVectors as v } from './band-vectors';
import { stepMessage } from './helpers';

/** A fake band: frames messages the way the real one does and decodes what the phone sends. */
function fakeBand() {
  const handshake = new Uint8Array(105);
  handshake[0] = 104;
  handshake[1] = 0x14;
  handshake[0x2c] = 0x01;
  handshake[0x2d] = 0xf4;
  const r = new Reassembler();
  return {
    handshake,
    frames: (service: number, message: Uint8Array) => encodeMessage(service, message, 500),
    /** Phone writes → whole messages, e.g. "oobe:01040200000005000e". */
    read(out: Output): string[] {
      const got: string[] = [];
      for (const w of out.writes) {
        if (w.length === 105) {
          got.push(`handshake-reply:${w[1].toString(16)}`);
          continue;
        }
        const m = r.push(decodeFrame(w));
        if (m) got.push(`${Object.entries(Service).find(([, id]) => id === m.service)?.[0]}:${hex(m.message)}`);
      }
      return got;
    },
  };
}

const clock = { nowMs: () => 1_798_286_192_000, utcOffsetSeconds: () => 0 };
const events = (out: Output, type: BandEvent['type']) => out.events.filter((e) => e.type === type);

function feed(session: BandSession, frames: Uint8Array[]): Output {
  const all: Output = { writes: [], events: [] };
  for (const f of frames) {
    const o = session.onNotification(f);
    all.writes.push(...o.writes);
    all.events.push(...o.events);
  }
  return all;
}

describe('BandSession: full conversation with a fake band', () => {
  const band = fakeBand();
  const s = new BandSession(clock);

  it('answers the handshake and starts setup with WatchInfo', () => {
    const out = s.onNotification(band.handshake);
    expect(band.read(out)).toEqual(['handshake-reply:15', 'oobe:01040200000005000e']);
    expect(events(out, 'handshake')).toEqual([{ type: 'handshake', transportMtu: 500 }]);
  });

  it('walks WatchInfo → DeviceStatus → InitSettings → UserAgreement', () => {
    let out = feed(s, band.frames(1, new TextEncoder().encode('\x41\x01\x0cR390XXU0AZA3')));
    expect(events(out, 'firmware')).toEqual([{ type: 'firmware', version: 'R390XXU0AZA3' }]);
    expect(band.read(out)).toEqual(['oobe:020100']);

    out = feed(s, band.frames(1, fromHex('42010102')));
    const [settings] = band.read(out);
    expect(settings.startsWith('oobe:83010d00')).toBe(true);

    out = feed(s, band.frames(1, fromHex('43015f02000301')));
    expect(events(out, 'time-set')).toHaveLength(1);
    expect(band.read(out)).toEqual(['oobe:840101']);
  });

  it('after UserAgreement: reports setup, asks battery, probes health', () => {
    const out = feed(s, band.frames(1, Uint8Array.of(0x44)));
    expect(events(out, 'setup-complete')).toHaveLength(1);
    expect(band.read(out)).toEqual(['settings:02', 'health:34', 'notifications:0d', 'call:0801', 'settings:20']);
    expect(s.setupStage).toBe('ready');
  });

  it('reports the battery', () => {
    const out = feed(s, band.frames(Service.settings, fromHex('42055f0600')));
    expect(events(out, 'battery')).toEqual([{ type: 'battery', battery: { percent: 95, charging: false } }]);
  });

  it('answers the health capability requests, then requests data once', () => {
    let out = feed(s, band.frames(Service.health, fromHex(v.gmRequest)));
    expect(band.read(out)).toEqual([`health:${v.gmResponse}`]);

    out = feed(s, band.frames(Service.health, Uint8Array.of(0xa0, 0x17, 0xe0, 0x13, 0x27)));
    const sent = band.read(out);
    expect(sent[0]).toBe(`health:${v.wearableCapabilityResponse}`);
    expect(sent[1].startsWith('health:03e0')).toBe(true);
    expect(events(out, 'health-ready')).toEqual([{ type: 'health-ready', protocol: 301 }]);

    out = feed(s, band.frames(Service.health, Uint8Array.of(0xa0, 0x17, 0xe0, 0x16, 0x27)));
    expect(band.read(out)).toHaveLength(1); // capability answered again, no second data request
  });

  it('acks the band\'s own REQUEST_DATA', () => {
    const out = feed(s, band.frames(Service.health, fromHex(v.bandRequestData)));
    expect(band.read(out)).toEqual([`health:${v.bandRequestDataAck}`]);
  });

  it('receives steps, acks them, and counts a resend once', () => {
    const msg = stepMessage(0x2725, [
      { start1990s: 1_167_000_000, steps: 46 },
      { start1990s: 1_167_000_060, steps: 64 },
    ]);
    let out = feed(s, band.frames(Service.health, msg));
    expect(band.read(out)).toEqual(['health:4202e0252704020101']);
    expect(events(out, 'steps')).toHaveLength(1);

    out = feed(s, band.frames(Service.health, msg));
    const last = events(out, 'steps').pop() as Extract<BandEvent, { type: 'steps' }>;
    expect(last.all.reduce((n, i) => n + i.steps, 0)).toBe(110);
    expect(s.stepIntervals).toHaveLength(2);
  });

  it('assembles chunked health data, acks each step, then acks the sync', () => {
    const payload = stepMessage(0x2730, [{ start1990s: 1_167_000_120, steps: 10 }]);
    const half = Math.ceil(payload.length / 2);
    const chunk = (flag: number, n: number, data: Uint8Array) => concat([0x3f, flag], [n, 0, 0, 0], data);
    let out = feed(s, band.frames(Service.health, chunk(0x08, 0, payload.subarray(0, half))));
    expect(band.read(out)).toEqual([]);
    out = feed(s, band.frames(Service.health, chunk(0x0a, 1, payload.subarray(half))));
    expect(band.read(out)).toEqual(['health:3e0902000000', 'health:4202e0302704020101']);
    expect(s.stepIntervals.reduce((n, i) => n + i.steps, 0)).toBe(120);
  });

  it('reports a corrupted frame as an error instead of crashing', () => {
    const out = s.onNotification(fromHex('0505000000000000'));
    expect(events(out, 'error')).toHaveLength(1);
  });

  it('can resync time and battery on demand', () => {
    expect(band.read(s.syncTime())[0].startsWith('oobe:8301')).toBe(true);
    expect(band.read(s.requestBattery())).toEqual(['settings:02']);
  });
});

describe('BandSession: Get steps before the health channel is ready', () => {
  it('re-sends the health probe instead of a data request, and says why', () => {
    const band = fakeBand();
    const s = new BandSession(clock);
    s.onNotification(band.handshake);
    feed(s, band.frames(1, new TextEncoder().encode('\x41\x01\x0cR390XXU0AZA3')));
    feed(s, band.frames(1, fromHex('42010102')));
    feed(s, band.frames(1, fromHex('43015f02000301')));
    band.read(feed(s, band.frames(1, Uint8Array.of(0x44)))); // setup done, first probe sent

    const out = s.requestHealthData(); // the band hasn't answered the probe yet
    expect(band.read(out)).toEqual(['health:34']);
    expect(events(out, 'error')).toEqual([
      { type: 'error', message: 'Health channel not ready yet; asked the band again. Try Get steps in a few seconds.' },
    ]);
  });
});

/** A session that has finished setup and the health capability exchange. */
function readySession(options?: { ackAfterSave: boolean }) {
  const band = fakeBand();
  const s = new BandSession(clock, undefined, options);
  s.onNotification(band.handshake);
  feed(s, band.frames(1, new TextEncoder().encode('\x41\x01\x0cR390XXU0AZA3')));
  feed(s, band.frames(1, fromHex('42010102')));
  feed(s, band.frames(1, fromHex('43015f02000301')));
  feed(s, band.frames(1, Uint8Array.of(0x44)));
  feed(s, band.frames(Service.health, fromHex(v.gmRequest)));
  band.read(feed(s, band.frames(Service.health, Uint8Array.of(0xa0, 0x17, 0xe0, 0x13, 0x27))));
  return { band, s };
}

describe('BandSession: typed health records and ack after save', () => {
  const msg = stepMessage(0x2725, [{ start1990s: 1_167_000_000, steps: 46 }]);

  it('reports each SYNC_DATA as a numbered batch of typed records', () => {
    const { band, s } = readySession();
    const out = feed(s, band.frames(Service.health, msg));
    const [batch] = events(out, 'health-records') as Extract<BandEvent, { type: 'health-records' }>[];
    expect(batch.dataType).toBe(7);
    expect(batch.steps.map((i) => i.steps)).toEqual([46]);
    expect(batch).toMatchObject({ vitals: [], sleepEpisodes: [], sleepStages: [] });
    expect(band.read(out)).toEqual(['health:4202e0252704020101']); // default: ack straight away
  });

  it('with ackAfterSave, holds the ack until confirmRecords(batch)', () => {
    const { band, s } = readySession({ ackAfterSave: true });
    const out = feed(s, band.frames(Service.health, msg));
    expect(band.read(out)).toEqual([]);
    const [batch] = events(out, 'health-records') as Extract<BandEvent, { type: 'health-records' }>[];
    expect(band.read(s.confirmRecords(batch.batch))).toEqual(['health:4202e0252704020101']);
    expect(band.read(s.confirmRecords(batch.batch))).toEqual([]); // only once
  });

  it('decodes heart rate records into the batch', () => {
    const { band, s } = readySession();
    const rec = concat([1], le32(Date.UTC(2026, 11, 26) / 1000 - 631_152_000), [32, 72]);
    const hr = concat([0x82, 3, 0xe0, 0x31, 0x27, 10, 0], le32(rec.length), rec);
    const out = feed(s, band.frames(Service.health, hr));
    const [batch] = events(out, 'health-records') as Extract<BandEvent, { type: 'health-records' }>[];
    expect(batch.vitals).toEqual([expect.objectContaining({ type: 10, value: 72, startMs: Date.UTC(2026, 11, 26) })]);
  });
});

describe('BandSession: media screen-state messages (D-056)', () => {
  it('answers 01 01 <state> with 57 01 01 <state>', () => {
    const { band, s } = readySession();
    const out = feed(s, band.frames(Service.media, fromHex('010102')));
    const sent = band.read(out);
    expect(sent[0]).toBe('media:57010102');
    // First time: also announce the "iPhone music" player (Cycle 8, D-108).
    expect(sent.slice(1).map((m) => m.slice(0, 8))).toEqual(['media:d8', 'media:d1', 'media:d2']);
    expect(band.read(feed(s, band.frames(Service.media, fromHex('010101'))))).toEqual(['media:57010101']);
  });
});

describe('BandSession: music and find my phone (Cycle 8)', () => {
  it('passes a pressed music button on, ignores the release', () => {
    const { band, s } = readySession();
    expect(events(feed(s, band.frames(Service.media, fromHex('0401020202'))), 'media-remote')).toEqual([{ type: 'media-remote', action: 'playPause' }]);
    expect(events(feed(s, band.frames(Service.media, fromHex('0401020201'))), 'media-remote')).toEqual([]);
  });

  it('tells the band when music starts or stops, once the player is announced', () => {
    const { band, s } = readySession();
    expect(band.read(s.setMusicPlaying(true))).toEqual([]); // band hasn't opened music yet
    feed(s, band.frames(Service.media, fromHex('010101')));
    const sent = band.read(s.setMusicPlaying(false));
    expect(sent).toHaveLength(1);
    expect(sent[0].startsWith('media:d2040102')).toBe(true); // paused
    expect(band.read(s.setMusicPlaying(false))).toEqual([]); // no change, nothing sent
  });

  it('passes the sound slider on and reports the iPhone volume (D-110)', () => {
    const { band, s } = readySession();
    expect(events(feed(s, band.frames(Service.media, fromHex('0701020201000000'))), 'media-volume'))
      .toEqual([{ type: 'media-volume', command: { action: 'up', value: 1 } }]);
    expect(band.read(s.setPhoneVolume(11))).toEqual([]); // music screen not open yet
    feed(s, band.frames(Service.media, fromHex('010101')));
    expect(band.read(feed(s, band.frames(Service.media, fromHex('06'))))).toEqual(['media:5502010b0000000202']);
    expect(band.read(s.setPhoneVolume(11))).toEqual([]); // unchanged
    expect(band.read(s.setPhoneVolume(11, true))).toEqual(['media:5502010b0000000202']); // after a slider move
    expect(band.read(s.setPhoneVolume(12))).toEqual(['media:5502010c0000000202']);
  });

  it('reports Find My Phone start and stop from the band', () => {
    const { band, s } = readySession();
    expect(events(feed(s, band.frames(Service.findPhone, fromHex('00'))), 'find-phone')).toEqual([{ type: 'find-phone', ringing: true }]);
    expect(events(feed(s, band.frames(Service.findPhone, fromHex('01'))), 'find-phone')).toEqual([{ type: 'find-phone', ringing: false }]);
  });
});

describe('BandSession: notifications and calls (Cycle 5)', () => {
  const note = { appId: 22, title: 'Mum', body: 'Hi', appName: 'Messages', category: 'msg', packageName: 'com.samsung.android.messaging' };

  it('asks for the notification capability and enables calls after setup', () => {
    const band = fakeBand();
    const s = new BandSession(clock);
    s.onNotification(band.handshake);
    feed(s, band.frames(1, new TextEncoder().encode('\x41\x01\x0cR390XXU0AZA3')));
    feed(s, band.frames(1, fromHex('42010102')));
    feed(s, band.frames(1, fromHex('43015f02000301')));
    const out = feed(s, band.frames(1, Uint8Array.of(0x44)));
    expect(band.read(out)).toEqual(expect.arrayContaining(['notifications:0d', 'call:0801']));
  });

  it('queues notifications until the band answers the capability request, then sends them with rising sequence numbers', () => {
    const { band, s } = readySession();
    expect(band.read(s.sendNotification(note))).toEqual([]);
    const out = feed(s, band.frames(Service.notifications, Uint8Array.of(0x4d, 0x02, 0x05, 0x01)));
    const sent = band.read(out);
    expect(sent).toHaveLength(1);
    expect(sent[0].startsWith('notifications:800b00010101000000')).toBe(true);
    const next = band.read(s.sendNotification(note));
    expect(next[0].startsWith('notifications:800b00010102000000')).toBe(true);
  });

  it('drops queued notifications older than 2 minutes; sends anyway after the capability timeout', () => {
    let now = 1_000_000;
    const band = fakeBand();
    const s = new BandSession({ nowMs: () => now, utcOffsetSeconds: () => 0 });
    s.sendNotification({ ...note, title: 'old' });
    now += 3 * 60_000;
    s.sendNotification({ ...note, title: 'new' });
    const sent = band.read(s.notificationsTimeout());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain(Buffer.from('new').toString('hex'));
  });

  it('reports the band\'s acks', () => {
    const { band, s } = readySession();
    feed(s, band.frames(Service.notifications, Uint8Array.of(0x4d, 0x02, 0x05, 0x01)));
    const out = feed(s, band.frames(Service.notifications, Uint8Array.of(0x40, 0x01, 0x01, 0x00, 0x00, 0x00, 0x0b, 0x01)));
    expect(events(out, 'notification-ack')).toEqual([{ type: 'notification-ack', seq: 1, accepted: true }]);
  });

  it('call: ringing sends enable, contact and ringing; answered and ended send states; missed sends the missed-call packet', () => {
    const { band, s } = readySession();
    const ring = band.read(s.callRinging());
    expect(ring[0]).toBe('call:0801');
    expect(ring[1].startsWith('call:82070001')).toBe(true);
    expect(ring[2]).toBe('call:0301');
    expect(band.read(s.callAnswered())).toEqual(['call:0302']);
    expect(band.read(s.callEnded())).toEqual(['call:0300']);
    expect(band.read(s.callMissed())[0].startsWith('call:8603')).toBe(true);
  });
});

describe('BandSession: call alerts setting (BUG-007)', () => {
  it('tells the band calls are off when the setting is off, and on again when switched', () => {
    const band = fakeBand();
    const s = new BandSession(clock, undefined, { ackAfterSave: false, callAlerts: false });
    s.onNotification(band.handshake);
    feed(s, band.frames(1, new TextEncoder().encode('\x41\x01\x0cR390XXU0AZA3')));
    feed(s, band.frames(1, fromHex('42010102')));
    feed(s, band.frames(1, fromHex('43015f02000301')));
    expect(band.read(feed(s, band.frames(1, Uint8Array.of(0x44))))).toContain('call:0800');
    expect(band.read(s.setCallAlerts(true))).toEqual(['call:0801']);
  });
});

describe('BandSession: notification text stays out of the log', () => {
  it('logs only the header and length of a notification frame', () => {
    const { band, s } = readySession();
    feed(s, band.frames(Service.notifications, Uint8Array.of(0x4d, 0x02, 0x05, 0x01)));
    const out = s.sendNotification({ appId: 22, title: 'Secret', body: 'Hello there', appName: 'Messages', packageName: 'p' });
    const logs = events(out, 'log') as Extract<BandEvent, { type: 'log' }>[];
    expect(logs[0].hex).toMatch(/^800a…\(\d+ B, text hidden\)$/);
    expect(logs[0].hex).not.toContain(Buffer.from('Secret').toString('hex'));
  });
});

describe('BandSession: band settings, watch faces, goals, find my band (Cycle 7)', () => {
  it('reads all settings after setup and reports them', () => {
    const { band, s } = readySession();
    const reply = Uint8Array.of(0x60, 0x03, 7, 6, 9, 1, 14, 15, 0);
    const out = feed(s, band.frames(Service.settings, reply));
    expect(events(out, 'settings')).toEqual([{ type: 'settings', settings: { brightness: 6, alwaysOn: true, timeoutSeconds: 15 } }]);
    expect(s.bandSettings.brightness).toBe(6);
  });

  it('changes a setting, then asks for it back, and merges the reply', () => {
    const { band, s } = readySession();
    expect(band.read(s.changeSetting({ key: 'alwaysOn', value: false }))).toEqual(['settings:060900', 'settings:20']);
    expect(band.read(s.changeSetting({ key: 'sleepMode', value: true }))).toEqual(['settings:4b1601']); // no read-back
    feed(s, band.frames(Service.settings, Uint8Array.of(0x60, 0x01, 7, 6)));
    const out = feed(s, band.frames(Service.settings, Uint8Array.of(0x46, 9, 0)));
    expect(events(out, 'settings')).toEqual([{ type: 'settings', settings: { brightness: 6, alwaysOn: false } }]);
  });

  it('refuses a bad value without sending anything', () => {
    const { band, s } = readySession();
    const out = s.changeSetting({ key: 'brightness', value: 12 });
    expect(band.read(out)).toEqual([]);
    expect(events(out, 'error')).toHaveLength(1);
  });

  it('keeps battery replies separate from settings', () => {
    const { band, s } = readySession();
    const out = feed(s, band.frames(Service.settings, fromHex('42055f0600')));
    expect(events(out, 'battery')).toHaveLength(1);
    expect(events(out, 'settings')).toHaveLength(0);
  });

  it('lists faces, selects one and reports the switch', () => {
    const { band, s } = readySession();
    expect(band.read(s.requestFaces())).toEqual(['watchFace:00']);
    let out = feed(s, band.frames(Service.watchFace, fromHex('410301180204161d03')));
    expect(events(out, 'faces')).toEqual([{ type: 'faces', faces: [{ id: 22, wireId: 22, style: 3, name: null, current: false }] }]);
    expect(band.read(s.selectFace({ wireId: 22, style: 3 }))).toEqual(['watchFace:0304161d03']);
    out = feed(s, band.frames(Service.watchFace, fromHex('4304161d03')));
    expect(events(out, 'face-selected')).toEqual([{ type: 'face-selected', wireId: 22, changed: true }]);
  });

  it('asks for the installed list once if the all-faces reply is not understood', () => {
    const { band, s } = readySession();
    s.requestFaces();
    const out = feed(s, band.frames(Service.watchFace, Uint8Array.of(0xc0, 0x01)));
    expect(band.read(out)).toEqual(['watchFace:01']);
    expect(band.read(feed(s, band.frames(Service.watchFace, Uint8Array.of(0xc0, 0x01))))).toEqual([]);
  });

  it('sends goals with the band\'s own calories and reads the result', () => {
    const { band, s } = readySession();
    const uuid = '00112233-4455-6677-8899-aabbccddeeff';
    const sent = band.read(s.setGoals({ steps: 10_000, activeMinutes: 30 }, uuid, clock.nowMs()));
    expect(sent).toHaveLength(1);
    expect(sent[0].startsWith('health:8205e0')).toBe(true);
    const seq = sent[0].slice('health:8205e0'.length, 'health:8205e0'.length + 4);
    // 10,000 steps = 10 27 00 00 after tag 0x17; calories default 500 = f4 01 00 00 after tag 0x2b.
    expect(sent[0]).toContain('1710270000');
    expect(sent[0]).toContain('2bf4010000');
    const out = feed(s, band.frames(Service.health, fromHex(`4202e0${seq}04020101`)));
    expect(events(out, 'goals-result')).toEqual([{ type: 'goals-result', accepted: true }]);
  });

  it('waits for the health channel before sending goals', () => {
    const band = fakeBand();
    const s = new BandSession(clock);
    s.onNotification(band.handshake);
    expect(band.read(s.setGoals({ steps: 8000, activeMinutes: 45 }, '00112233-4455-6677-8899-aabbccddeeff', clock.nowMs()))).toEqual([]);
    feed(s, band.frames(1, new TextEncoder().encode('\x41\x01\x0cR390XXU0AZA3')));
    feed(s, band.frames(1, fromHex('42010102')));
    feed(s, band.frames(1, fromHex('43015f02000301')));
    feed(s, band.frames(1, Uint8Array.of(0x44)));
    feed(s, band.frames(Service.health, fromHex(v.gmRequest)));
    const sent = band.read(feed(s, band.frames(Service.health, Uint8Array.of(0xa0, 0x17, 0xe0, 0x13, 0x27))));
    expect(sent.some((m) => m.startsWith('health:8205e0'))).toBe(true);
  });

  it('find my band rings as a call and stops; call alerts off are restored', () => {
    const band = fakeBand();
    const s = new BandSession(clock, undefined, { ackAfterSave: false, callAlerts: false });
    s.onNotification(band.handshake);
    // Read the sent messages from the log: the contact frame is 105 bytes, which the fake band's
    // read() would mistake for a handshake reply.
    const ring = events(s.findBand(), 'log').map((e) => (e.type === 'log' ? `${e.service}:${e.hex}` : ''));
    expect(ring[0]).toBe('call:0801');
    expect(ring[1]).toContain(Buffer.from('Find my band').toString('hex'));
    expect(ring[2]).toBe('call:0301');
    expect(band.read(s.stopFindBand())).toEqual(['call:0300', 'call:0800']);
  });
});

describe('BandSession: tiles (Cycle 8)', () => {
  it('reports the tile list the band sends at connection', () => {
    const { band, s } = readySession();
    const out = feed(s, band.frames(Service.widgets, fromHex('00010203170201030202ff')));
    expect(events(out, 'tiles')).toEqual([{ type: 'tiles', tiles: { shown: [23], hidden: [2] } }]);
  });

  it('sets tiles, then reads them back; refuses a bad layout', () => {
    const { band, s } = readySession();
    expect(band.read(s.setTiles({ shown: [2, 23], hidden: [] }))).toEqual(['widgets:0101020302020103170202', 'widgets:00']);
    const bad = s.setTiles({ shown: [], hidden: [2] });
    expect(band.read(bad)).toEqual([]);
    expect(events(bad, 'error')).toHaveLength(1);
  });
});

describe('BandSession: weather (Cycle 8)', () => {
  it('reports the band asking for weather and sends the reply', () => {
    const { band, s } = readySession();
    const out = feed(s, band.frames(Service.weather, fromHex('010101')));
    expect(events(out, 'weather-request')).toEqual([{ type: 'weather-request', kind: 1 }]);
    const f = {
      place: { name: 'X', region: '', country: '', timezone: 'UTC' }, updatedMs: 1_800_000_000_000, temperature: 20, feelsLike: 20, high: 21, low: 10,
      yesterdayHigh: 20, yesterdayLow: 9, humidity: 50, windKmh: 5, uvIndex: 2, code: 0, isDay: true, sunrise: 1, sunset: 2, hours: [], days: [],
    };
    const out2 = s.sendWeather(f);
    const sent = band.read(out2);
    expect(sent).toHaveLength(1);
    expect(sent[0].startsWith('weather:c1')).toBe(true);
    // The shareable log hides the place and time zone (review, Cycle 8).
    const logs = out2.events.filter((e) => e.type === 'log' && e.direction === 'tx');
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ hex: expect.stringContaining('text hidden') });
  });
});

