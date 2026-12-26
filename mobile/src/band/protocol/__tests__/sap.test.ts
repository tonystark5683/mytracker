import { concat, fromHex, hex } from '../bytes';
import { watchInfoRequest } from '../messages';
import { crc16Arc, decodeFrame, encodeMessage, handshakeMtu, handshakeReply, isHandshakeRequest, Reassembler } from '../sap';

const reassemble = (frames: Uint8Array[]) => {
  const r = new Reassembler();
  let got = null;
  for (const f of frames) got = r.push(decodeFrame(f)) ?? got;
  return got;
};

describe('SAP framing', () => {
  it('CRC-16/ARC of "123456789" is 0xBB3D (standard check value)', () => {
    expect(crc16Arc(new TextEncoder().encode('123456789'))).toBe(0xbb3d);
  });

  it('encodes WatchInfo at MTU 500 exactly like the captured frame', () => {
    expect(encodeMessage(1, watchInfoRequest, 500).map(hex)).toEqual(['000dc5c10040010101040200000005000e60ea']);
  });

  it('decodes the captured WatchInfo frame', () => {
    const f = decodeFrame(fromHex('000dc5c10040010101040200000005000e60ea'));
    expect(f.kind).toBe(0);
    expect(f.service).toBe(1);
    expect(hex(f.payload)).toBe(hex(watchInfoRequest));
  });

  it('uses the short prefix below MTU 256', () => {
    const [frame] = encodeMessage(11, Uint8Array.of(2), 100);
    expect(frame[0]).toBe(frame[1]);
    expect(decodeFrame(frame).service).toBe(11);
  });

  it.each([500, 200, 120])('fragments and reassembles a long message at MTU %i', (mtu) => {
    const message = Uint8Array.from({ length: 1500 }, (_, i) => (i * 7) & 0xff);
    const frames = encodeMessage(10, message, mtu);
    expect(frames.length).toBeGreaterThan(1);
    for (const f of frames) expect(f.length).toBeLessThanOrEqual(mtu);
    expect(reassemble(frames)).toEqual({ service: 10, message });
  });

  it('rejects a frame with a bad CRC', () => {
    const frame = fromHex('000dc5c10040010101040200000005000e60ea');
    frame[frame.length - 1] ^= 0xff;
    expect(() => decodeFrame(frame)).toThrow('CRC');
  });

  it('drops a message whose fragments arrive out of order', () => {
    const frames = encodeMessage(10, new Uint8Array(1200).fill(1), 500);
    const r = new Reassembler();
    expect(r.push(decodeFrame(frames[0]))).toBeNull();
    expect(r.push(decodeFrame(frames[2]))).toBeNull();
    expect(r.push(decodeFrame(frames[1]))).toBeNull();
  });

  it('refuses more than 16 fragments', () => {
    expect(() => encodeMessage(10, new Uint8Array(5000), 100)).toThrow('16 fragments');
  });
});

describe('handshake', () => {
  const request = new Uint8Array(105);
  request[0] = 104;
  request[1] = 0x14;
  request[0x2c] = 0x01;
  request[0x2d] = 0xf4;

  it('recognises the 105-byte capability request and its MTU', () => {
    expect(isHandshakeRequest(request)).toBe(true);
    expect(handshakeMtu(request)).toBe(500);
    expect(isHandshakeRequest(concat(request, [0]))).toBe(false);
  });

  it('replies with the same bytes and byte 1 = 0x15', () => {
    const reply = handshakeReply(request);
    expect(reply[1]).toBe(0x15);
    expect(hex(reply.subarray(2))).toBe(hex(request.subarray(2)));
    expect(request[1]).toBe(0x14);
  });
});
