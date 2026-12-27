import { concat, fromHex, hex, le32 } from '../bytes';
import {
  bandRequestDataAck,
  capabilitySequence,
  gmCapabilityResponse,
  LargeDataReceiver,
  mergeStepIntervals,
  parseGmRequest,
  parseStepIntervals,
  requestDataAccepted,
  requestDataRequest,
  syncDataAck,
  totalSteps,
  wearableCapabilityResponse,
} from '../health';
import { bandVectors as v } from './band-vectors';
import { stepMessage } from './helpers';

describe('health capability (real bytes the band accepted)', () => {
  it('parses the band\'s GM capability request', () => {
    expect(parseGmRequest(fromHex(v.gmRequest))).toEqual({ sequence: 0x2712, protocol: 301 });
  });

  it('builds the exact GM capability response the band accepted', () => {
    const { sequence, protocol } = parseGmRequest(fromHex(v.gmRequest))!;
    expect(hex(gmCapabilityResponse(sequence, protocol))).toBe(v.gmResponse);
  });

  it('builds the exact 759-byte wearable capability response the band accepted', () => {
    const msg = wearableCapabilityResponse(v.wearableCapabilitySequence);
    expect(msg.length).toBe(759);
    expect(hex(msg)).toBe(v.wearableCapabilityResponse);
  });

  it('reads the capability sequence', () => {
    expect(capabilitySequence(Uint8Array.of(0xa0, 0x17, 0xe0, 0x13, 0x27))).toBe(0x2713);
  });
});

describe('health data requests and acks (real bytes)', () => {
  it('builds the exact REQUEST_DATA we sent', () => {
    const nowMs = (0x45910df0 + 631_152_000) * 1000;
    expect(hex(requestDataRequest(0x2b68, nowMs))).toBe(v.requestData);
  });

  it('recognises the band accepting our REQUEST_DATA', () => {
    expect(requestDataAccepted(fromHex(v.requestDataAccepted))).toBe(0x2b68);
    expect(requestDataAccepted(fromHex('43e0682b0402010001'))).toBeNull();
  });

  it('acks the band\'s own REQUEST_DATA exactly as the band accepted', () => {
    expect(hex(bandRequestDataAck(fromHex(v.bandRequestData))!)).toBe(v.bandRequestDataAck);
  });

  it('acks SYNC_DATA with its sequence', () => {
    expect(hex(syncDataAck(fromHex('8202e01b2795'))!)).toBe('4202e01b2704020101');
  });
});

describe('large health data', () => {
  it('joins chunks and acks with the chunk count', () => {
    const r = new LargeDataReceiver();
    expect(r.accept(concat([0x3f, 0x08], le32(0), [1, 2]))).toEqual({ payload: null, ack: null });
    expect(r.accept(concat([0x3f, 0x09], le32(1), [3]))).toEqual({ payload: null, ack: null });
    const last = r.accept(concat([0x3f, 0x0a], le32(2), [4]))!;
    expect([...last.payload!]).toEqual([1, 2, 3, 4]);
    expect(hex(last.ack!)).toBe('3e0903000000');
  });

  it('rejects a skipped chunk and acks failure', () => {
    const r = new LargeDataReceiver();
    r.accept(concat([0x3f, 0x08], le32(0), [1]));
    expect(hex(r.accept(concat([0x3f, 0x09], le32(5), [2]))!.ack!)).toBe('3e0805000000');
  });

  it('ignores messages that are not chunks', () => {
    expect(new LargeDataReceiver().accept(Uint8Array.of(0x82, 1))).toBeNull();
  });
});

describe('step records', () => {
  const minute = (m: number) => 1_167_000_000 + m * 60;

  it('parses interval records like the band sends (46 + 64 steps)', () => {
    const iv = parseStepIntervals(stepMessage(9, [{ start1990s: minute(0), steps: 46 }, { start1990s: minute(1), steps: 64 }]))!;
    expect(iv.map((i) => i.steps)).toEqual([46, 64]);
    expect(iv[1].startMs - iv[0].startMs).toBe(60_000);
    expect(iv[0].startMs).toBe((minute(0) + 631_152_000) * 1000);
  });

  it('counts a resent record once (the 220-vs-110 bug from the PC test)', () => {
    const msg = stepMessage(9, [{ start1990s: minute(0), steps: 46 }, { start1990s: minute(1), steps: 64 }]);
    let known = mergeStepIntervals(new Map(), parseStepIntervals(msg)!);
    known = mergeStepIntervals(known, parseStepIntervals(msg)!);
    expect(totalSteps(known.values())).toBe(110);
  });

  it('parses a whole day of minutes in one message (BUG-014: 128-record cap dropped evening syncs)', () => {
    const day = Array.from({ length: 1440 }, (_, m) => ({ start1990s: minute(m), steps: 1 }));
    const iv = parseStepIntervals(stepMessage(9, day));
    expect(iv).not.toBeNull();
    expect(iv!.length).toBe(1440);
    expect(totalSteps(iv!)).toBe(1440);
  });

  it('rejects impossible values instead of guessing', () => {
    expect(parseStepIntervals(stepMessage(9, [{ start1990s: minute(0), steps: 200_000 }]))).toBeNull();
    expect(parseStepIntervals(fromHex('8202e0092705'))).toBeNull();
  });
});
