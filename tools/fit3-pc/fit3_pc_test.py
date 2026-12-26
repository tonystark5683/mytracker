"""
MyTracker Cycle 1, task 0: talk to a Galaxy Fit3 (SM-R390) from a Windows PC.

Connects over Bluetooth LE, answers the band's handshake, runs the setup
messages (WatchInfo, DeviceStatus, InitSettings = time sync, UserAgreement),
reads the battery, then runs the health exchange and asks for step data.
Every frame is written to captures/ (gitignored: it holds personal health data).

Protocol ported from yuriyurin/Fit3-App (GPL-3.0-only), files
protocol/Fit3SapCodec.kt, SaMessageCodec.kt, Fit3OobeCodec.kt,
Fit3BatteryCodec.kt, Fit3HealthCodec.kt, Fit3HealthLargeDataReceiver.kt.
See .claude/research/02-fit3-ble-protocol.md.

Usage (from tools/fit3-pc):
    python fit3_pc_test.py --selftest          # offline checks, no band needed
    python fit3_pc_test.py                     # scan, connect, run everything
    python fit3_pc_test.py --address AA:BB:..  # connect to a known band
    python fit3_pc_test.py --pair              # ask Windows to pair first
"""

from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import json
import struct
import sys
import time
from pathlib import Path

SERVICE_UUID = "00001a1a-0000-1000-8000-00805f9b34fb"
NOTIFY_UUID = "797ae4e9-2e58-4fe8-b48d-b5c79599fb9b"
WRITE_UUID = "63e30bad-4206-4596-839f-e47cbf7a4b5d"

SVC_OOBE, SVC_HEALTH, SVC_SETTINGS = 1, 10, 11
SVC_NAMES = {1: "OOBE", 3: "Call", 4: "Location", 5: "Weather", 6: "Face", 7: "Notif",
             8: "Calendar", 9: "Media", 10: "Health", 11: "Settings", 15: "Widgets",
             18: "QuickMsg", 19: "QuickPanel", 24: "Apps", 30: "OTA"}

EPOCH_1990_MS = 631_152_000_000
LOCALE_EN = 13  # Fit3Bridge BandLanguages: en=13


# ---------------------------------------------------------------- SAP framing

def crc16_arc(data: bytes) -> int:
    crc = 0
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if crc & 1 else crc >> 1
    return crc & 0xFFFF


def _crc_bytes(data: bytes) -> bytes:
    return crc16_arc(data).to_bytes(2, "big")


def _transport(body: bytes, mtu: int) -> bytes:
    if mtu < 256:
        if len(body) > 255:
            raise ValueError("body too long for short prefix")
        prefix = bytes([len(body), len(body)])
    else:
        length = len(body).to_bytes(2, "big")
        prefix = length + _crc_bytes(length)
    return prefix + body + _crc_bytes(body)


def encode_message(service: int, message: bytes, mtu: int, stream: int = 0) -> list[bytes]:
    """One SAP message -> one or more frames (Fit3SapCodec.encodeMessage)."""
    try:
        single = _transport(bytes([0, 0x40, service, service]) + message, mtu)
        if len(single) <= mtu:
            return [single]
    except ValueError:
        pass  # too long for one frame: fragment below (Fit3SapCodec uses runCatching here)
    prefix = 2 if mtu < 256 else 4
    first_cap = mtu - prefix - 2 - 4
    cont_cap = mtu - prefix - 2 - 2
    frames = [_transport(bytes([1 << 1, (stream << 5) | 0, service, service]) + message[:first_cap], mtu)]
    offset, seq = first_cap, 1
    while offset < len(message):
        if seq > 15:
            raise ValueError("needs more than 16 fragments")
        take = min(cont_cap, len(message) - offset)
        kind = 3 if offset + take >= len(message) else 2
        frames.append(_transport(bytes([kind << 1, (stream << 5) | seq]) + message[offset:offset + take], mtu))
        offset += take
        seq += 1
    return frames


def decode_frame(frame: bytes) -> tuple[int, int, int, int | None, bytes]:
    """-> (kind, sequence, stream, service or None, payload)"""
    if len(frame) < 8:
        raise ValueError("frame too short")
    short_ok = frame[0] == frame[1] and frame[0] + 4 == len(frame)
    long_len = (frame[0] << 8) | frame[1]
    long_ok = len(frame) >= 10 and long_len + 6 == len(frame) and frame[2:4] == _crc_bytes(frame[0:2])
    if short_ok:
        prefix = 2
    elif long_ok:
        prefix = 4
    else:
        raise ValueError("bad SAP prefix")
    body = frame[prefix:-2]
    if frame[-2:] != _crc_bytes(body):
        raise ValueError("bad SAP CRC")
    flags = body[0]
    if flags >> 6:
        raise ValueError("SAP control frame")
    kind = (flags >> 1) & 3
    first = kind in (0, 1)
    if first and (len(body) < 4 or body[2] != body[3]):
        raise ValueError("bad service bytes")
    return kind, body[1] & 0x0F, body[1] >> 5, (body[2] if first else None), body[4 if first else 2:]


class Reassembler:
    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.service, self.stream, self.next, self.data = None, -1, 0, bytearray()

    def push(self, kind, seq, stream, service, payload):
        if kind == 0:
            self.reset()
            return (service, bytes(payload))
        if kind == 1:
            self.reset()
            if seq != 0 or service is None:
                return None
            self.service, self.stream, self.next = service, stream, 1
            self.data += payload
            return None
        if self.service is None or stream != self.stream or seq != self.next or len(self.data) + len(payload) > 4096:
            self.reset()
            return None
        self.data += payload
        self.next += 1
        if kind != 3:
            return None
        out = (self.service, bytes(self.data))
        self.reset()
        return out


# ------------------------------------------------------------ message helpers

def le16(v: int) -> bytes:
    return struct.pack("<H", v)


def short_param(pid: int, v: int) -> bytes:
    return bytes([pid]) + le16(v)


def int_param(pid: int, v: int) -> bytes:
    return bytes([pid]) + struct.pack("<i", v)


def string_param(pid: int, s: str) -> bytes:
    raw = s.encode("utf-8")[:255]
    return bytes([pid, len(raw)]) + raw


WATCH_INFO = bytes([0x01, 0x04, 0x02, 0, 0, 0, 0x05, 0, 0x0E])
DEVICE_STATUS = bytes([0x02, 0x01, 0x00])
USER_AGREEMENT = bytes([0x84, 0x01, 0x01])
BATTERY_REQUEST = bytes([0x02])
HEALTH_PROBE = bytes([0x34])  # fixed request id 52 (plugin health capability request)


def init_settings(now_s: int, utc_offset_s: int, locale: int = LOCALE_EN, hour24: bool = True) -> bytes:
    epoch = str(now_s).encode("ascii")
    off = abs(utc_offset_s)
    return (bytes([0x83, 1]) + le16(locale) + bytes([2, 0, 3, len(epoch)]) + epoch
            + bytes([4, 1 if utc_offset_s < 0 else 0]) + le16(off) + bytes([5, 1 if hour24 else 0]))


def parse_battery(msg: bytes):
    if not msg or msg[0] != 0x42:
        return None
    level = charging = None
    for i in range(1, len(msg) - 1, 2):
        if msg[i] == 5 and msg[i + 1] <= 100:
            level = msg[i + 1]
        if msg[i] == 6 and msg[i + 1] <= 3:
            charging = msg[i + 1]
    return (level, bool(charging)) if level is not None and charging is not None else None


def find_firmware(msg: bytes):
    import re
    m = re.search(rb"R390[A-Z0-9]{7,12}", msg)
    return m.group().decode() if m else None


# ------------------------------------------------------------------ health

def _json(**kv) -> str:
    return "{" + ",".join(f'"{k}":{v}' for k, v in kv.items()) + "}"


def gm_capability_response(sequence: int, protocol: int) -> bytes:
    # E2 06 D0 02 D1 00 D2 <7006011> D3 <6040000> E0 <seq> E1 <proto>
    return (bytes([0xE2, 6, 0xD0, 2, 0xD1, 0]) + int_param(0xD2, 7_006_011) + int_param(0xD3, 6_040_000)
            + short_param(0xE0, sequence) + short_param(0xE1, protocol))


def wearable_capability_response(sequence: int) -> bytes:
    q = lambda s: json.dumps(s)  # noqa: E731
    params = [
        short_param(0xE0, sequence),
        bytes([0xA1, 4, 0x51]),
        int_param(0xA2, 7_006_011),
        string_param(0xC0, "com.samsung.android.app.shealth.RESPONSE_CAPABILITY"),
        string_param(0xC1, "shealth"),
        string_param(0xC2, "wearable"),
        string_param(0xAE, _json(pedometer="4")),
        string_param(0xAF, _json(wearable_messaging="true", compression="true", wm_chunk_size="10000",
                                 sync_duration="30", blob_compression="true")),
        string_param(0xB1, _json(common_sync=q("com.samsung.android.app.shealth.wearable.syncmanager"))),
        string_param(0xB3, _json(pedometer_sync=_json(support_wearable_all_step="true"),
                                 goal_support=_json(pedometer="1", floor="1", water="0"),
                                 daily_activity=_json(support="false"),
                                 dashboard_config_sync=_json(version="1000", is_support="true"))),
        string_param(0xAC, _json(os=q("android"), os_version=q("16"), country_iso=q(""), one_ui_version="-1")),
        string_param(0xC3, _json(message_version="5.18", message_support="true", message_compression="true",
                                 message_compression_format=q("gzip"), message_size="10000")),
        string_param(0xAD, _json(support="false", target_list=q("settings.band.manage_exercises"))),
    ]
    return bytes([0xE0, len(params)]) + b"".join(params)


def request_data(sequence: int, now_ms: int) -> bytes:
    end = max(0, min(0xFFFFFFFF, now_ms // 1000 - 631_152_000))
    return (bytes([3]) + short_param(0xE0, sequence) + bytes([5, 25, 1, 0, 2, 0, 0, 3, 4, 51])
            + int_param(4, 0) + int_param(5, 0) + bytes([6]) + struct.pack("<I", end) + bytes([7, 1]))


def read_seq(msg: bytes, offset: int):
    return struct.unpack_from("<H", msg, offset)[0] if offset + 2 <= len(msg) and msg[offset - 1] == 0xE0 else None


def parse_gm_request(msg: bytes):
    if len(msg) < 2 or msg[0] != 0xA2:
        return None
    count, i, seq, proto = msg[1], 2, None, None
    for _ in range(count):
        if i >= len(msg):
            break
        pid = msg[i]; i += 1
        if pid == 0xE0:
            seq = struct.unpack_from("<H", msg, i)[0]; i += 2
        elif pid == 0xE1:
            proto = struct.unpack_from("<H", msg, i)[0]; i += 2
        elif pid in (0xD0, 0xD1):
            i += 1
        elif pid in (0xD2, 0xD3):
            i += 4
        else:
            break
    return (seq, proto) if seq is not None and proto is not None else None


def capability_sequence(msg: bytes):
    if len(msg) >= 5 and msg[2] == 0xE0:
        return struct.unpack_from("<H", msg, 3)[0]
    for i in range(2, len(msg) - 2):
        if msg[i] == 0xE0:
            return struct.unpack_from("<H", msg, i + 1)[0]
    return None


def parse_pedometer(msg: bytes):
    """SYNC_DATA type 7 interval records -> list of (start, steps, walk, run, meters, kcal, ms)."""
    if len(msg) < 8 or msg[0] != 0x82 or msg[2] != 0xE0 or msg[5] != 7:
        return None
    out, i = [], 6
    for _ in range(128):
        if i >= len(msg):
            return out or None
        more = msg[i]; i += 1
        if more not in (0, 1):
            return None
        rec = {}
        for field in (5, 1, 2, 3, 16, 17, 18, 19, 20, 21, 22, 23):
            if i >= len(msg) or msg[i] != field:
                return None
            i += 1
            width = 1 if field == 23 else 4
            if i + width > len(msg):
                return None
            if width == 4:
                raw = msg[i:i + 4]
                if field in (17, 19):
                    rec[field] = struct.unpack("<f", raw)[0]
                else:
                    rec[field] = struct.unpack("<I", raw)[0]
            i += width
        start = dt.datetime.fromtimestamp((rec[1] * 1000 + EPOCH_1990_MS) / 1000)
        out.append((start, rec[16], rec[21], rec[20], rec[17], rec[19], rec[22]))
        if more == 0:
            return out
    return None


class LargeData:
    """Health chunks: 3F <flag> <number LE32> <data>; ack 3E <09|08> <count LE32>."""

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.buf, self.next = bytearray(), 0

    def accept(self, msg: bytes):
        if not msg or (msg[0] & 0x3F) != 63:
            return None
        ack = lambda n, ok: bytes([62, 0x09 if ok else 0x08]) + struct.pack("<I", n)  # noqa: E731
        if len(msg) < 6:
            self.reset()
            return (None, ack(0, False))
        flag, number = msg[1] & 3, struct.unpack_from("<I", msg, 2)[0]
        if flag == 0 and number == 0:
            self.reset()
        if flag > 2 or (flag == 0) != (number == 0) or number != self.next or self.next >= 256:
            self.reset()
            return (None, ack(number, False))
        self.buf += msg[6:]
        self.next += 1
        if flag != 2:
            return (None, None)
        payload, count = bytes(self.buf), self.next
        self.reset()
        return (payload, ack(count, True))


# ------------------------------------------------------------- self-test

def selftest() -> int:
    ok = True

    def check(name, cond):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + name)
        ok &= bool(cond)

    vec = bytes.fromhex("000dc5c10040010101040200000005000e60ea")
    check("WatchInfo frame at MTU 500 matches captured vector", encode_message(1, WATCH_INFO, 500) == [vec])
    k, s, st, svc, pl = decode_frame(vec)
    check("decode WatchInfo vector", (k, svc, pl) == (0, 1, WATCH_INFO))
    ts = init_settings(1_700_000_000, 3 * 3600, locale=57)
    check("time-sync vector (2023-11-14 22:13:20Z, Moscow, locale 57)",
          ts == bytes.fromhex("830139000200030a313730303030303030300400302a0501"))
    check("battery 42 05 3a 06 00 = 58%, not charging", parse_battery(bytes.fromhex("42053a0600")) == (58, False))
    big = wearable_capability_response(7)
    frames = encode_message(SVC_HEALTH, big, 500)
    r, got = Reassembler(), None
    for f in frames:
        got = r.push(*decode_frame(f)) or got
    check(f"wearable capability ({len(big)} B) fragments and reassembles ({len(frames)} frames)",
          got == (SVC_HEALTH, big))
    small = encode_message(SVC_HEALTH, big, 200)
    r2, got2 = Reassembler(), None
    for f in small:
        got2 = r2.push(*decode_frame(f)) or got2
    check("short-prefix framing at MTU 200 round-trips", got2 == (SVC_HEALTH, big))
    gm = gm_capability_response(0x1234, 0x0105)
    check("GM capability response layout", gm[:6] == bytes([0xE2, 6, 0xD0, 2, 0xD1, 0]) and gm[-6:] == bytes([0xE0, 0x34, 0x12, 0xE1, 0x05, 0x01]))
    check("parse GM request A2 02 E0 .. E1 ..", parse_gm_request(bytes([0xA2, 2, 0xE0, 0x34, 0x12, 0xE1, 0x05, 0x01])) == (0x1234, 0x0105))
    rd = request_data(5, 1_700_000_000_000)
    check("REQUEST_DATA is 3 + E0 seq + 25-byte DeviceInfo", rd[:4] == bytes([3, 0xE0, 5, 0]) and rd[-2:] == bytes([7, 1]))
    # synthetic one-record SYNC_DATA type 7: 1200 steps
    rec = bytearray([0])
    for field in (5, 1, 2, 3, 16, 17, 18, 19, 20, 21, 22, 23):
        rec.append(field)
        if field == 23:
            rec.append(0)
        elif field == 1:
            rec += struct.pack("<I", 1_100_000_000)
        elif field == 16:
            rec += struct.pack("<I", 1200)
        elif field in (17, 19):
            rec += struct.pack("<f", 850.5 if field == 17 else 40.0)
        elif field == 21:
            rec += struct.pack("<I", 1100)
        elif field == 20:
            rec += struct.pack("<I", 100)
        else:
            rec += struct.pack("<I", 0)
    sync = bytes([0x82, 2, 0xE0, 9, 0, 7]) + bytes(rec)
    p = parse_pedometer(sync)
    check("parse synthetic pedometer record (1200 steps)", p is not None and p[0][1] == 1200 and p[0][2] == 1100)
    ld = LargeData()
    a = ld.accept(bytes([0x3F, 0]) + struct.pack("<I", 0) + b"abc")
    b = ld.accept(bytes([0x3F, 2]) + struct.pack("<I", 1) + b"def")
    check("large-data chunks join and ack 3E 09 count=2", a == (None, None) and b == (b"abcdef", bytes([62, 9, 2, 0, 0, 0])))
    print("\nSELFTEST " + ("PASSED" if ok else "FAILED"))
    return 0 if ok else 1


# ------------------------------------------------------------- live session

class Session:
    def __init__(self, client, log_path: Path) -> None:
        self.client = client
        self.mtu = 500
        self.ready = asyncio.Event()
        self.queue: asyncio.Queue = asyncio.Queue()
        self.reasm = Reassembler()
        self.large = LargeData()
        self.log = log_path.open("a", encoding="utf-8")
        self.write_lock = asyncio.Lock()
        self.with_response = True
        self.summary: dict = {}
        self.health_seq = int(time.time()) & 0x7FFF or 1

    def note(self, line: str) -> None:
        stamp = dt.datetime.now().strftime("%H:%M:%S.%f")[:-3]
        self.log.write(f"{stamp} {line}\n")
        self.log.flush()
        print(f"{stamp} {line}")

    def on_notify(self, _char, data: bytearray) -> None:
        data = bytes(data)
        if len(data) == 105 and data[0] == 104 and data[1] == 0x14:
            self.queue.put_nowait(("handshake", data))
            return
        try:
            out = self.reasm.push(*decode_frame(data))
        except ValueError as e:
            self.note(f"RX bad frame ({e}): {data.hex()}")
            return
        if out:
            self.queue.put_nowait(("msg", out))

    async def write_raw(self, data: bytes) -> None:
        async with self.write_lock:
            await self.client.write_gatt_char(WRITE_UUID, data, response=self.with_response)

    async def send(self, service: int, message: bytes, label: str = "") -> None:
        self.note(f"TX {SVC_NAMES.get(service, service):>8} {label} {message.hex()}")
        for frame in encode_message(service, message, self.mtu):
            await self.write_raw(frame)

    async def wait_for(self, service: int, predicate, timeout: float):
        end = time.monotonic() + timeout
        while (left := end - time.monotonic()) > 0:
            try:
                kind, item = await asyncio.wait_for(self.queue.get(), left)
            except asyncio.TimeoutError:
                break
            if kind == "msg":
                svc, msg = item
                await self.handle_background(svc, msg)
                if svc == service and predicate(msg):
                    return msg
        return None

    async def handle_background(self, svc: int, msg: bytes) -> None:
        self.note(f"RX {SVC_NAMES.get(svc, svc):>8} {msg.hex()}")
        if svc == SVC_HEALTH:
            await self.handle_health(msg)

    async def handle_health(self, msg: bytes) -> None:
        chunk = self.large.accept(msg)
        if chunk is not None:
            payload, ack = chunk
            if ack:
                await self.send(SVC_HEALTH, ack, "chunk-ack")
            if payload is None:
                return
            self.note(f"   Health large payload assembled ({len(payload)} B)")
            msg = payload
        head = msg[0]
        mid, is_request = head & 0x3F, not (head & 0x40)
        if mid == 34 and is_request:
            gm = parse_gm_request(msg)
            if gm:
                self.summary["health_protocol"] = gm[1]
                await self.send(SVC_HEALTH, gm_capability_response(*gm), "gm-capability")
        elif mid == 32 and is_request:
            seq = capability_sequence(msg)
            if seq is not None:
                await self.send(SVC_HEALTH, wearable_capability_response(seq), "wearable-capability")
                self.summary["capability_done"] = True
        elif mid == 1 and is_request:
            await self.send(SVC_HEALTH, bytes([0x41]), "check-status-ack")
        elif mid == 3 and is_request and len(msg) >= 4 and msg[1] == 0xE0:
            await self.send(SVC_HEALTH, bytes([0x43, 0xE0, msg[2], msg[3], 4, 2, 1, 1]), "band-request-data-ack")
        elif mid == 4 and is_request:
            await self.send(SVC_HEALTH, bytes([0x44]), "wearable-msg-ack")
        elif mid == 2 and is_request:
            if len(msg) >= 5 and msg[2] == 0xE0:
                await self.send(SVC_HEALTH, bytes([0x42, 0x02, 0xE0, msg[3], msg[4], 4, 2, 1, 1]), "sync-ack")
            self.summary.setdefault("sync_data_types", []).append(msg[5] if len(msg) > 5 else None)
            steps = parse_pedometer(msg)
            if steps:
                total = sum(r[1] for r in steps)
                self.summary.setdefault("step_records", []).extend(
                    [{"start": r[0].isoformat(), "steps": r[1]} for r in steps])
                self.note(f"   STEPS: {len(steps)} interval records, {total} steps in this packet")
        elif head == 0x43 and len(msg) >= 8 and msg[4:8] == bytes([4, 2, 1, 1]):
            self.summary["request_data_accepted"] = True
            self.note("   Band accepted our REQUEST_DATA")

    async def run(self) -> None:
        await self.client.start_notify(NOTIFY_UUID, self.on_notify)
        self.note("Subscribed to notifications; waiting for the band's handshake (up to 20 s)…")
        try:
            kind, data = await asyncio.wait_for(self.queue.get(), 20)
        except asyncio.TimeoutError:
            self.note("No handshake from the band. Reset the band or try --pair, then run again.")
            return
        self.mtu = (data[0x2C] << 8) | data[0x2D]
        self.note(f"RX handshake (transport MTU {self.mtu}); replying")
        reply = bytearray(data)
        reply[1] = 0x15
        await self.write_raw(bytes(reply))
        self.summary["handshake"] = True
        await asyncio.sleep(0.3)

        # Setup (OOBE)
        await self.send(SVC_OOBE, WATCH_INFO, "watch-info")
        info = await self.wait_for(SVC_OOBE, lambda m: m[:1] == b"\x41", 15)
        self.summary["firmware"] = find_firmware(info) if info else None
        self.note(f"   Firmware: {self.summary['firmware']}")
        await self.send(SVC_OOBE, DEVICE_STATUS, "device-status")
        await self.wait_for(SVC_OOBE, lambda m: m[:1] == b"\x42", 15)
        now = time.time()
        offset = time.localtime(now).tm_gmtoff
        await self.send(SVC_OOBE, init_settings(int(now), offset), "init-settings/time")
        self.summary["time_set"] = await self.wait_for(SVC_OOBE, lambda m: m[:1] == b"\x43", 15) is not None
        await self.send(SVC_OOBE, USER_AGREEMENT, "user-agreement")
        self.summary["setup_complete"] = await self.wait_for(SVC_OOBE, lambda m: m[:1] == b"\x44", 15) is not None

        # Battery
        await self.send(SVC_SETTINGS, BATTERY_REQUEST, "battery")
        bat = await self.wait_for(SVC_SETTINGS, lambda m: m[:1] == b"\x42", 10)
        self.summary["battery"] = parse_battery(bat) if bat else None
        self.note(f"   Battery: {self.summary['battery']}")

        # Health
        await self.send(SVC_HEALTH, HEALTH_PROBE, "health-probe")
        await self.wait_for(SVC_HEALTH, lambda m: False, 8)  # let capability requests arrive
        self.health_seq = (self.health_seq % 0xFFFF) + 1
        await self.send(SVC_HEALTH, request_data(self.health_seq, int(time.time() * 1000)), f"request-data seq={self.health_seq}")
        self.note("Listening for health data for 60 s (keep the band close)…")
        await self.wait_for(SVC_HEALTH, lambda m: False, 60)


async def main_live(args) -> int:
    try:
        from bleak import BleakClient, BleakScanner
    except ImportError:
        print("bleak is not installed. Run: python -m pip install -r requirements.txt")
        return 2

    root = Path(__file__).resolve().parents[2]
    captures = root / "captures"
    captures.mkdir(exist_ok=True)
    log_path = captures / f"fit3-pc-{dt.datetime.now():%Y%m%d-%H%M%S}.log"

    address = args.address
    if not address:
        print("Scanning 15 s for a Galaxy Fit3…")
        found = await BleakScanner.discover(timeout=15, return_adv=True)
        candidates = []
        for dev, adv in found.values():
            name = adv.local_name or dev.name or ""
            uuids = [u.lower() for u in (adv.service_uuids or [])]
            if "fit3" in name.lower() or SERVICE_UUID in uuids:
                candidates.append((dev, name, adv.rssi))
        if not candidates:
            print("No Galaxy Fit3 found. Is it reset, awake, close by, and not connected to another phone?")
            for dev, adv in found.values():
                if adv.local_name:
                    print(f"  seen: {adv.local_name}  {dev.address}  rssi {adv.rssi}")
            return 1
        candidates.sort(key=lambda c: c[2] or -999, reverse=True)
        dev, name, rssi = candidates[0]
        print(f"Found {name} {dev.address} (rssi {rssi})")
        address = dev.address

    async with BleakClient(address, timeout=30) as client:
        session = Session(client, log_path)
        session.note(f"Connected to {address}; ATT MTU {getattr(client, 'mtu_size', '?')}")
        if args.pair:
            try:
                await client.pair()
                session.note("Paired (Windows)")
            except Exception as e:  # noqa: BLE001
                session.note(f"Pairing failed or not needed: {e}")
        for svc in client.services:
            if svc.uuid.lower() == SERVICE_UUID:
                for ch in svc.characteristics:
                    if ch.uuid.lower() == WRITE_UUID:
                        session.with_response = "write" in ch.properties
                        session.note(f"Write characteristic properties: {ch.properties}")
        try:
            await session.run()
        except Exception as e:  # noqa: BLE001
            session.note(f"ERROR: {type(e).__name__}: {e}")
        summary = session.summary
        # The band resends records; key by start minute (as Fit3-App does) so nothing counts twice.
        by_start = {r["start"]: r["steps"] for r in summary.get("step_records", [])}
        steps = sum(by_start.values())
        print("\n================ RESULT ================")
        print(f"Handshake:        {'yes' if summary.get('handshake') else 'NO'}")
        print(f"Firmware:         {summary.get('firmware')}")
        print(f"Time set:         {'yes' if summary.get('time_set') else 'NO'}")
        print(f"Setup complete:   {'yes' if summary.get('setup_complete') else 'NO'}")
        print(f"Battery:          {summary.get('battery')}")
        print(f"Health protocol:  {summary.get('health_protocol')}")
        print(f"Health data sent: {'yes' if summary.get('sync_data_types') else 'NO'} types={summary.get('sync_data_types')}")
        print(f"Steps in records: {steps if summary.get('step_records') else 'none received'}")
        print(f"Full log:         {log_path}")
        session.note("RESULT " + json.dumps(summary, default=str))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--selftest", action="store_true", help="run offline checks and exit")
    ap.add_argument("--address", help="Bluetooth address of the band (skip scanning)")
    ap.add_argument("--pair", action="store_true", help="ask Windows to pair before talking")
    args = ap.parse_args()
    if args.selftest:
        return selftest()
    return asyncio.run(main_live(args))


if __name__ == "__main__":
    sys.exit(main())
