import { hex } from '../bytes';
import {
  callContact,
  callEnable,
  CallState,
  callState,
  encodeNotification,
  isNotificationCapabilityReply,
  missedCall,
  parseNotificationAck,
  truncateUtf8,
} from '../alerts';

// Layouts from GokulArumugam/Fit3Bridge NotificationCodec.swift (port of Fit3-App, GPL-3.0) and CallCodec.swift.
const ms = 0x0102030405; // small fixed time so the LE64 is easy to read: 05 04 03 02 01 00 00 00

describe('notifications (service 7)', () => {
  it('encodes a message notification with category, in field order', () => {
    const b = encodeNotification({ seq: 1, appId: 22, millis: ms, title: 'Mum', body: 'Hi', appName: 'Messages', category: 'msg', packageName: 'com.samsung.android.messaging' });
    const text = (id: number, s: string) => `${id.toString(16).padStart(2, '0')}${s.length.toString(16).padStart(2, '0')}${Buffer.from(s).toString('hex')}`;
    expect(hex(b)).toBe(
      '800b' + '0001' + '0101000000' + text(6, '22') + '020504030201000000' + text(3, 'Mum') +
        '040200' + Buffer.from('Hi').toString('hex') + text(14, 'Messages') + '0f01' + '1000' + text(12, 'msg') +
        text(18, 'com.samsung.android.messaging'),
    );
  });

  it('without a category: 10 parameters; without popup: header 0x85', () => {
    const b = encodeNotification({ seq: 7, appId: 20, millis: 0, title: 'T', body: '', appName: 'MyTracker', packageName: 'p', popup: false });
    expect(b[0]).toBe(0x85);
    expect(b[1]).toBe(10);
    expect(hex(b)).not.toContain('0c03');
  });

  it('cuts title to 60 bytes and body to 100 bytes on a character boundary', () => {
    expect(truncateUtf8('a'.repeat(70), 60).length).toBe(60);
    // "é" is 2 bytes: 31 of them = 62 bytes; cutting at 60 must not split a character.
    const cut = truncateUtf8('é'.repeat(31), 61);
    expect(cut.length).toBe(60);
    expect(Buffer.from(cut).toString('utf8')).toBe('é'.repeat(30));
  });

  it('reads the band\'s capability reply and its acks', () => {
    expect(isNotificationCapabilityReply(Uint8Array.of(0x4d, 0x02, 0x05, 0x01))).toBe(true);
    expect(isNotificationCapabilityReply(Uint8Array.of(0x4c, 0x02))).toBe(false);
    expect(parseNotificationAck(Uint8Array.of(0x40, 0x01, 0x05, 0x00, 0x00, 0x00, 0x0b, 0x01))).toEqual({ seq: 5, accepted: true });
    expect(parseNotificationAck(Uint8Array.of(0x40, 0x01, 0x05, 0x00, 0x00, 0x00, 0x0b, 0x00))).toEqual({ seq: 5, accepted: false });
    expect(parseNotificationAck(Uint8Array.of(0x40, 0x01, 0x05))).toBeNull();
  });
});

describe('calls (service 3)', () => {
  it('enable, state and contact packets', () => {
    expect(hex(callEnable(true))).toBe('0801');
    expect(hex(callState(CallState.ringing))).toBe('0301');
    expect(hex(callState(CallState.ended))).toBe('0300');
    const agent = 'com.samsung.android.providers.sacall.SACallHandlerService';
    const c = callContact({ name: 'Incoming call', number: '', millis: ms });
    expect(hex(c)).toBe(
      '8207' + '0001' + '0701000000' + '05' + agent.length.toString(16) + Buffer.from(agent).toString('hex') +
        '060504030201000000' + '040d' + Buffer.from('Incoming call').toString('hex') + '0300' + '0900',
    );
  });

  it('missed call', () => {
    expect(hex(missedCall({ name: 'Missed call', number: '', millis: ms }))).toBe(
      '8603' + '040b' + Buffer.from('Missed call').toString('hex') + '0300' + '060504030201000000',
    );
  });
});
