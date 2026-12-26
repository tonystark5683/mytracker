/**
 * Notifications (service 7) and call alerts (service 3).
 * Notification layout ported from GokulArumugam/Fit3Bridge NotificationCodec.swift, itself a port of
 * yuriyurin/Fit3-App Fit3NotificationCodec.kt (GPL-3.0-only). Call layout from Fit3Bridge CallCodec.swift
 * (recovered from Samsung's Fit3 plugin; personal use only, golden rule 9). See cycle-05 file.
 */
import { type Bytes, concat, le16, le32, utf8 } from './bytes';

// ------------------------------------------------------------------- shared helpers

/** UTF-8 bytes of `s`, cut to at most `max` bytes without splitting a character. */
export function truncateUtf8(s: string, max: number): Bytes {
  const b = utf8(s);
  if (b.length <= max) return b;
  let end = max;
  while (end > 0 && (b[end] & 0xc0) === 0x80) end--; // don't stop inside a multi-byte character
  return b.subarray(0, end);
}

/** 64-bit little-endian for millisecond times (safe up to 2^53). */
function le64(v: number): number[] {
  const lo = v % 0x1_0000_0000;
  const hi = Math.floor(v / 0x1_0000_0000);
  return [...le32(lo), ...le32(hi)];
}

const shortText = (id: number, s: string, max: number) => {
  const b = truncateUtf8(s, max);
  return concat([id, b.length], b);
};

// ------------------------------------------------------------------- notifications

/** Ask the band for its notification capability; it must answer before we send (Fit3Bridge waits up to 3 tries). */
export const notificationCapabilityRequest = Uint8Array.of(0x0d);

/** The band's capability reply: message id 13. */
export function isNotificationCapabilityReply(message: Bytes): boolean {
  return message.length >= 2 && (message[0] & 0x3f) === 13;
}

/** Fit3Bridge's app ids and Android package names the band knows. */
export const BandApp = {
  test: { appId: 20, packageName: 'com.fit3bridge.app', appName: 'MyTracker', category: undefined },
  phone: { appId: 21, packageName: 'com.samsung.android.dialer', appName: 'Phone', category: 'call' },
  messages: { appId: 22, packageName: 'com.samsung.android.messaging', appName: 'Messages', category: 'msg' },
  mail: { appId: 23, packageName: 'com.google.android.gm', appName: 'Mail', category: 'email' },
  other: { appId: 24, packageName: 'com.fit3bridge.other', appName: 'Other', category: undefined },
} as const;

export type NotificationInput = {
  seq: number;
  appId: number;
  millis: number;
  title: string;
  body: string;
  appName: string;
  category?: string;
  packageName: string;
  /** Show it on the band's screen (default). False = add silently. */
  popup?: boolean;
};

export function encodeNotification(n: NotificationInput): Bytes {
  const hasCategory = !!n.category;
  const body = truncateUtf8(n.body, 100);
  return concat(
    [0x80 | (n.popup === false ? 5 : 0), 10 + (hasCategory ? 1 : 0)],
    [0, 1], // normal notification
    [1, ...le32(n.seq)],
    shortText(6, String(n.appId), 60),
    [2, ...le64(n.millis)],
    shortText(3, n.title, 60),
    [4, ...le16(body.length)],
    body,
    shortText(14, n.appName, 60),
    [15, 1],
    [16, 0],
    hasCategory ? shortText(12, n.category!, 60) : [],
    shortText(18, n.packageName, 60),
  );
}

/** The band's ack `40 01 <seq LE32> 0b <status>`; status 1 = shown. */
export function parseNotificationAck(message: Bytes): { seq: number; accepted: boolean } | null {
  if (message.length !== 8 || message[0] !== 0x40 || message[1] !== 1 || message[6] !== 11) return null;
  const seq = (message[2] | (message[3] << 8) | (message[4] << 16) | (message[5] << 24)) >>> 0;
  return { seq, accepted: message[7] === 1 };
}

// ------------------------------------------------------------------- calls

export const CallState = { ended: 0, ringing: 1, answered: 2 } as const;
const CALL_AGENT = 'com.samsung.android.providers.sacall.SACallHandlerService';

export const callEnable = (on: boolean): Bytes => Uint8Array.of(0x08, on ? 1 : 0);
export const callState = (state: number): Bytes => Uint8Array.of(0x03, state);

/** Who's calling (iOS doesn't tell apps, so the name is a generic "Incoming call"). */
export function callContact(c: { name: string; number: string; millis: number; video?: boolean }): Bytes {
  return concat(
    [0x82, 7],
    [0, c.video ? 0 : 1],
    [7, ...le32(1)],
    shortText(5, CALL_AGENT, 127),
    [6, ...le64(Math.max(0, Math.round(c.millis)))],
    shortText(4, c.name === c.number ? '' : c.name, 127),
    shortText(3, c.number, 127),
    [9, 0],
  );
}

export function missedCall(c: { name: string; number: string; millis: number }): Bytes {
  return concat([0x86, 3], shortText(4, c.name, 127), shortText(3, c.number, 127), [6, ...le64(Math.max(0, Math.round(c.millis)))]);
}
