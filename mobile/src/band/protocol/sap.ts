/**
 * Samsung SAP transport framing for the Galaxy Fit3.
 * Ported from yuriyurin/Fit3-App (GPL-3.0-only) protocol/Fit3SapCodec.kt.
 * Spec: .claude/research/02-fit3-ble-protocol.md ("Framing").
 *
 * frame  = prefix | body | crc16(body)            CRC-16/ARC, big-endian
 * prefix = [len, len]                             transport MTU < 256
 *        = [lenHi, lenLo, crc16(len)]             otherwise
 * body   = [flags, seq, svc, svc, payload…]       single (flags 0, seq 0x40) or first fragment (kind 1)
 *        = [flags, seq, payload…]                 continue (kind 2) / last (kind 3)
 */
import { type Bytes, concat, equal } from './bytes';

export const GATT = {
  service: '00001a1a-0000-1000-8000-00805f9b34fb',
  notify: '797ae4e9-2e58-4fe8-b48d-b5c79599fb9b',
  write: '63e30bad-4206-4596-839f-e47cbf7a4b5d',
} as const;

const HANDSHAKE_LENGTH = 105;
const CAPABILITY_REQUEST = 0x14;
const CAPABILITY_RESPONSE = 0x15;
const MAX_MESSAGE = 4096;

export function crc16Arc(data: Bytes): number {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc & 0xffff;
}

const crcBytes = (data: Bytes): number[] => {
  const v = crc16Arc(data);
  return [(v >>> 8) & 0xff, v & 0xff];
};

function transport(body: Bytes, mtu: number): Bytes {
  if (mtu < 256) {
    if (body.length > 255) throw new RangeError('body too long for short prefix');
    return concat([body.length, body.length], body, crcBytes(body));
  }
  if (body.length > 0xffff) throw new RangeError('body too long');
  const length = Uint8Array.of((body.length >>> 8) & 0xff, body.length & 0xff);
  return concat(length, crcBytes(length), body, crcBytes(body));
}

/** One SAP message → one or more frames, each at most `mtu` bytes. */
export function encodeMessage(service: number, message: Bytes, mtu: number, stream = 0): Bytes[] {
  if (service < 1 || service > 31 || message.length === 0) throw new RangeError('bad service or empty message');
  if (mtu < 15 || mtu > 500) throw new RangeError('transport MTU must be 15..500');
  try {
    const single = transport(concat([0, 0x40, service, service], message), mtu);
    if (single.length <= mtu) return [single];
  } catch {
    // Too long for one frame: fragment below (Fit3SapCodec uses runCatching here).
  }
  const prefix = mtu < 256 ? 2 : 4;
  const firstCap = mtu - prefix - 2 - 4;
  const contCap = mtu - prefix - 2 - 2;
  const frames = [transport(concat([1 << 1, (stream << 5) | 0, service, service], message.subarray(0, firstCap)), mtu)];
  let offset = firstCap;
  let seq = 1;
  while (offset < message.length) {
    if (seq > 15) throw new RangeError('message needs more than 16 fragments');
    const take = Math.min(contCap, message.length - offset);
    const kind = offset + take >= message.length ? 3 : 2;
    frames.push(transport(concat([kind << 1, (stream << 5) | seq], message.subarray(offset, offset + take)), mtu));
    offset += take;
    seq++;
  }
  return frames;
}

export type Fragment = {
  kind: 0 | 1 | 2 | 3;
  sequence: number;
  stream: number;
  service: number | null;
  payload: Bytes;
};

export function decodeFrame(frame: Bytes): Fragment {
  if (frame.length < 8) throw new Error('frame too short');
  const shortOk = frame[0] === frame[1] && frame[0] + 4 === frame.length;
  const longLength = (frame[0] << 8) | frame[1];
  const longOk =
    frame.length >= 10 &&
    longLength + 6 === frame.length &&
    equal(frame.subarray(2, 4), Uint8Array.from(crcBytes(frame.subarray(0, 2))));
  const prefix = shortOk ? 2 : longOk ? 4 : 0;
  if (!prefix) throw new Error('bad SAP prefix');
  const body = frame.subarray(prefix, frame.length - 2);
  if (!equal(frame.subarray(frame.length - 2), Uint8Array.from(crcBytes(body)))) throw new Error('bad SAP CRC');
  if (body.length < 2) throw new Error('empty SAP body');
  const flags = body[0];
  if (flags >>> 6) throw new Error('SAP control frame not supported');
  const kind = ((flags >>> 1) & 3) as Fragment['kind'];
  const first = kind === 0 || kind === 1;
  if (first && (body.length < 4 || body[2] !== body[3])) throw new Error('bad SAP service bytes');
  return {
    kind,
    sequence: body[1] & 0x0f,
    stream: body[1] >>> 5,
    service: first ? body[2] : null,
    payload: body.slice(first ? 4 : 2),
  };
}

/** Joins fragments back into whole messages. One message at a time, at most 4096 bytes. */
export class Reassembler {
  private service: number | null = null;
  private stream = -1;
  private next = 0;
  private parts: Bytes[] = [];
  private size = 0;

  push(f: Fragment): { service: number; message: Bytes } | null {
    if (f.kind === 0) {
      this.reset();
      return f.service === null ? null : { service: f.service, message: f.payload };
    }
    if (f.kind === 1) {
      this.reset();
      if (f.sequence !== 0 || f.service === null) return null;
      this.service = f.service;
      this.stream = f.stream;
      this.next = 1;
      this.add(f.payload);
      return null;
    }
    if (this.service === null || f.stream !== this.stream || f.sequence !== this.next || this.size + f.payload.length > MAX_MESSAGE) {
      this.reset();
      return null;
    }
    this.add(f.payload);
    this.next++;
    if (f.kind !== 3) return null;
    const out = { service: this.service, message: concat(...this.parts) };
    this.reset();
    return out;
  }

  reset(): void {
    this.service = null;
    this.stream = -1;
    this.next = 0;
    this.parts = [];
    this.size = 0;
  }

  private add(p: Bytes): void {
    this.parts.push(p);
    this.size += p.length;
  }
}

/** The band's raw 105-byte capability request (not SAP-framed). */
export function isHandshakeRequest(data: Bytes): boolean {
  return data.length === HANDSHAKE_LENGTH && data[0] === 104 && data[1] === CAPABILITY_REQUEST;
}

/** Reply = the same 105 bytes with byte 1 changed to 0x15. */
export function handshakeReply(request: Bytes): Bytes {
  if (!isHandshakeRequest(request)) throw new Error('not a handshake request');
  const reply = request.slice();
  reply[1] = CAPABILITY_RESPONSE;
  return reply;
}

/** Transport MTU the band asks for (bytes 0x2c–0x2d, big-endian). */
export function handshakeMtu(request: Bytes): number {
  return (request[0x2c] << 8) | request[0x2d];
}
