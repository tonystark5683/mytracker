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
    python fit3_pc_test.py --settings          # Cycle 7: also test band settings, faces,
                                               # goals and the find-my-band ring, then restore

Cycle 7 additions ported from yuriyurin/Fit3-App Fit3SettingsCodec.kt and
Fit3ActivityGoalCodec.kt, and GokulArumugam/Fit3Bridge WatchFaceCodec.swift
(all GPL-3.0-only).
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

SVC_OOBE, SVC_CALL, SVC_FACE, SVC_HEALTH, SVC_SETTINGS = 1, 3, 6, 10, 11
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
    # Cycle 7 vectors (Fit3-App Fit3SettingsCodecTest / Fit3ActivityGoalCodecTest)
    full = bytes([0x60, 0x16, 0, 0, 1, 0, 2, 0, 3, 1, 4, 1, 5, 1, 0, 6, 1, 0, 7, 10, 8, 1, 9, 0, 10, 1, 11, 0,
                  12, 0, 13, 1, 14, 0x3C, 0, 15, 0x14, 0, 16, 0, 0, 17, 1, 0, 18, 0, 0, 19, 1, 20, 0, 21, 1])
    fs = parse_full_settings(full)
    check("full settings: brightness 10, timeout 60, double press 1, button right",
          fs.get(7) == 10 and fs.get(14) == 60 and fs.get(17) == 1 and fs.get(21) == 1 and fs.get(9) == 0)
    check("timeout 30 = 07 0e 1e 00", fixed_request(MSG_DISPLAY_LIST, short_param(P_TIMEOUT, 30)) == bytes([7, 0x0E, 0x1E, 0]))
    check("right wrist = 0a 14 01", fixed_request(MSG_ORIENTATION, bool_param(P_WRIST, True)) == bytes([0x0A, 0x14, 1]))
    check("sleep mode on = 4b 16 01 (response type)", fixed_response(MSG_SLEEP_MODE, bool_param(P_SLEEP_ON, True)) == bytes([0x4B, 0x16, 1]))
    check("theatre off = 4d 1b 00", fixed_response(MSG_THEATRE_MODE, bool_param(P_THEATRE_ON, False)) == bytes([0x4D, 0x1B, 0]))
    check("face select = 03 04 07 1d 02", face_select(7, 2) == bytes([3, 4, 7, 0x1D, 2]))
    global GOAL_UUID
    saved, GOAL_UUID = GOAL_UUID, bytes.fromhex("00112233445566778899aabbccddeeff")
    t = EPOCH_1990_MS + 0x451EA77E * 1000
    g = goals_request(10001, 6000, 90, 500, t, 10_800_000)
    GOAL_UUID = saved
    check("goals request matches Fit3-App vector (162 bytes)", len(g) == 162 and g[:44].hex().upper() ==
          "8205E01127090075FFEEDDCCBBAA99887766554433221100057EA71E45067EA71E4517701700000380CBA400")
    check("goal observations read back 6000/500/90", goal_observations(g) == [(9, 6000), (0x7C, 500), (0x7D, 90)])
    print("\nSELFTEST " + ("PASSED" if ok else "FAILED"))
    return 0 if ok else 1


# ------------------------------------------------- Cycle 7: band settings (service 11)
# Samsung SAMessageData header: bit 7 format (0 fixed), bit 6 type (0 request, 1 response), bits 0-5 id.

MSG_VIBRATION, MSG_BRIGHTNESS, MSG_DISPLAY, MSG_DISPLAY_LIST, MSG_ADVANCED = 3, 5, 6, 7, 8
MSG_ORIENTATION, MSG_SLEEP_MODE, MSG_THEATRE_MODE, MSG_FULL_SETTINGS = 10, 11, 13, 32
P_VIBRATION, P_BRIGHTNESS, P_AUTO_BRIGHTNESS, P_AOD, P_RAISE_WAKE, P_TOUCH_WAKE = 2, 7, 8, 9, 10, 11
P_TIMEOUT, P_DOUBLE_PRESS, P_SYNC_SLEEP, P_WRIST, P_BUTTON, P_SLEEP_ON, P_THEATRE_ON = 14, 17, 19, 20, 21, 22, 27
FULL_SETTINGS_SHORT = {5, 6, 14, 15, 16, 17, 18}
SETTING_NAMES = {P_VIBRATION: "vibration", P_BRIGHTNESS: "brightness", P_AUTO_BRIGHTNESS: "autoBrightness",
                 P_AOD: "alwaysOn", P_RAISE_WAKE: "raiseToWake", P_TOUCH_WAKE: "touchToWake", 12: "autoMedia",
                 P_TIMEOUT: "timeoutS", 15: "showLastApp", 16: "disconnectAlert", P_DOUBLE_PRESS: "doublePress",
                 18: "statusIndicator", P_SYNC_SLEEP: "syncSleepMode", P_WRIST: "rightWrist", P_BUTTON: "buttonRight"}


def fixed_request(mid: int, *params: bytes) -> bytes:
    return bytes([mid & 0x3F]) + b"".join(params)


def fixed_response(mid: int, *params: bytes) -> bytes:
    return bytes([0x40 | (mid & 0x3F)]) + b"".join(params)


def byte_param(pid: int, v: int) -> bytes:
    return bytes([pid, v])


def bool_param(pid: int, on: bool) -> bytes:
    return byte_param(pid, 1 if on else 0)


def parse_full_settings(msg: bytes) -> dict[int, int]:
    """Reply 0x60: count, then id/value pairs; ids in FULL_SETTINGS_SHORT are 2-byte little-endian."""
    if len(msg) < 2 or msg[0] != 0x60 or not 1 <= msg[1] <= 64:
        return {}
    out, i = {}, 2
    for _ in range(msg[1]):
        if i >= len(msg):
            break
        pid = msg[i]
        i += 1
        if pid in FULL_SETTINGS_SHORT:
            if i + 2 > len(msg):
                break
            out[pid] = msg[i] | (msg[i + 1] << 8)
            i += 2
        else:
            if i >= len(msg):
                break
            out[pid] = msg[i]
            i += 1
    return out


def byte_params(msg: bytes, wanted: set[int]) -> dict[int, int]:
    out, i = {}, 1
    while i + 1 < len(msg):
        if msg[i] in wanted:
            out[msg[i]] = msg[i + 1]
            i += 2
        else:
            i += 1
    return out


def describe_settings(p: dict[int, int]) -> str:
    return ", ".join(f"{SETTING_NAMES.get(k, k)}={v}" for k, v in sorted(p.items()))


# Watch faces (service 6): 00 all info, 01 installed list, 02 current, 03 04 <id> 1d <style> select.
FACES_ALL, FACES_INSTALLED, FACE_CURRENT = b"\x00", b"\x01", b"\x02"


def face_select(wire_id: int, style: int) -> bytes:
    return bytes([0x03, 0x04, wire_id, 0x1D, style])


def parse_face_entries(m: bytes, start: int, count: int):
    off, out = start, []
    for _ in range(min(count, 100)):
        if off + 2 > len(m) or m[off] != 24:
            return None
        nfields = m[off + 1]
        off += 2
        face = {"id": None, "style": None, "name": None, "current": False}
        for _ in range(nfields):
            if off + 2 > len(m):
                return None
            field, value = m[off], m[off + 1]
            off += 2
            if field in (5, 6, 7, 17, 19):
                if field == 6:
                    face["name"] = m[off:off + value].decode("utf-8", "replace").strip("\0 ") or None
                off += value
            elif field == 4:
                face["id"] = value
            elif field in (8, 29):
                face["style"] = value
            elif field == 11:
                face["current"] = value == 1
        out.append(face)
    return out


def parse_faces(m: bytes):
    if len(m) >= 9 and m[0] == 0xC0 and m[1] == 0 and m[3] == 1 and m[5] == 2 and m[7] == 3:
        return parse_face_entries(m, 9, m[8])
    if len(m) >= 3 and m[0] & 0x7F == 0x41 and m[1] == 3:
        return parse_face_entries(m, 3, m[2])
    return None


# Goals (health service 10, SYNC_DATA from the phone). Ranges from AZA3.
GOAL_UUID = bytes.fromhex("6d7974726b2d676f616c2d7063303031")  # fixed id for this PC tool


def goals_request(seq: int, steps: int, minutes: int, calories: int, updated_ms: int, offset_ms: int) -> bytes:
    assert 1000 <= steps <= 50_000 and 30 <= minutes <= 360 and 100 <= calories <= 5000
    t = (updated_ms - EPOCH_1990_MS) // 1000
    uid = GOAL_UUID[::-1]
    f = lambda tag, v: int_param(tag, v)  # noqa: E731

    def common(kind: int, start_tag: int) -> bytes:
        return bytes([kind, 0, 0x75]) + uid + f(5, t) + f(start_tag, t)

    return (bytes([0x82, 5, 0xE0]) + le16(seq)
            + common(9, 6) + f(0x17, steps) + f(3, offset_ms)
            + common(0x7C, 1) + f(3, offset_ms) + f(0x2B, calories)
            + common(0x7D, 1) + f(3, offset_ms) + f(0x2B, minutes)
            + common(0xA2, 6) + f(3, offset_ms)
            + bytes([0x10, 0, 0x11, 0, 0x12, 0]))


def goals_result(msg: bytes, seq: int):
    if len(msg) < 9 or msg[2] != 0xE0 or (msg[3] | msg[4] << 8) != seq or msg[5:8] != bytes([4, 2, 1]):
        return None
    if msg[0] in (0x42, 0xC2):
        return msg[8] == 1
    return None


def goal_observations(msg: bytes) -> list[tuple[int, int]]:
    """(type, value) for goal datasets 9 steps / 0x7C calories / 0x7D minutes in a band SYNC_DATA."""
    if len(msg) < 6 or msg[0] not in (0x82, 0x42) or msg[2] != 0xE0:
        return []
    widths = {9: {0x75: 16, 5: 4, 6: 4, 0x17: 4, 3: 4},
              0xA2: {0x75: 16, 5: 4, 6: 4, 3: 4, 0x10: 1, 0x11: 1, 0x12: 1}}
    other = {0x75: 16, 5: 4, 1: 4, 3: 4, 0x2B: 4}
    pos, out = 5, []
    for _ in range(max(0, min(msg[1], 32) - 1)):
        if pos >= len(msg):
            return out
        kind = msg[pos]
        pos += 1
        if kind not in (9, 0x7C, 0x7D, 0xA2):
            return out
        w = widths.get(kind, other)
        more = 1
        while more == 1:
            if pos >= len(msg):
                return out
            more = msg[pos]
            pos += 1
            fields = {}
            for _ in range(len(w)):
                if pos >= len(msg) or msg[pos] not in w:
                    return out
                tag = msg[pos]
                width = w[tag]
                fields[tag] = msg[pos + 1:pos + 1 + width]
                pos += 1 + width
            if kind != 0xA2:
                raw = fields[0x17 if kind == 9 else 0x2B]
                out.append((kind, struct.unpack("<i", raw)[0]))
    return out


# Find my band (D-078): ring like a call, then end it. Layout from our mobile/src/band/protocol/alerts.ts.
CALL_AGENT = b"com.samsung.android.providers.sacall.SACallHandlerService"


def call_contact(name: str, millis: int) -> bytes:
    n = name.encode("utf-8")[:127]
    return (bytes([0x82, 7, 0, 1, 7]) + struct.pack("<I", 1) + bytes([5, len(CALL_AGENT)]) + CALL_AGENT
            + bytes([6]) + struct.pack("<Q", millis) + bytes([4, len(n)]) + n + bytes([3, 0, 9, 0]))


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
        self.test_settings = False
        self.goal_targets = (10_000, 30, 500)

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
            obs = goal_observations(msg)
            if obs:
                self.summary.setdefault("goal_observations", []).extend(obs)
                self.note(f"   GOALS seen: {obs}")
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

        if self.test_settings:
            self.note("===== Cycle 7: settings test (everything is put back at the end) =====")
            await self.run_settings()
            await self.run_faces()

        # Health
        await self.send(SVC_HEALTH, HEALTH_PROBE, "health-probe")
        await self.wait_for(SVC_HEALTH, lambda m: False, 8)  # let capability requests arrive
        self.health_seq = (self.health_seq % 0xFFFF) + 1
        await self.send(SVC_HEALTH, request_data(self.health_seq, int(time.time() * 1000)), f"request-data seq={self.health_seq}")
        self.note("Listening for health data for 60 s (keep the band close)…")
        await self.wait_for(SVC_HEALTH, lambda m: False, 30 if self.test_settings else 60)
        if self.test_settings:
            await self.run_goals()
            await self.run_find_band()

    # ------------------------------------------------ Cycle 7 live settings test
    async def settings_request(self, mid: int, label: str, *params: bytes, timeout: float = 6):
        await self.send(SVC_SETTINGS, fixed_request(mid, *params), label)
        return await self.wait_for(SVC_SETTINGS, lambda m: m[:1] == bytes([0x40 | mid]), timeout)

    async def read_full(self, label: str = "full-settings") -> dict[int, int]:
        r = await self.settings_request(MSG_FULL_SETTINGS, label)
        p = parse_full_settings(r) if r else {}
        self.note(f"   SETTINGS: {describe_settings(p) if p else 'no reply'}")
        return p

    def result(self, name: str, ok, detail: str = "") -> None:
        self.summary.setdefault("settings_results", {})[name] = ok
        self.note(f"   [{'OK ' if ok else 'BAD' if ok is False else '?? '}] {name} {detail}")

    async def pause(self, text: str, seconds: float) -> None:
        self.note(f">>> LOOK AT THE BAND: {text} ({seconds:.0f} s)")
        await self.wait_for(SVC_SETTINGS, lambda m: False, seconds)

    async def run_settings(self) -> None:
        before = await self.read_full()
        self.summary["settings_before"] = {SETTING_NAMES.get(k, k): v for k, v in before.items()}
        if not before:
            self.result("read all settings", False)
            return
        self.result("read all settings", True)

        # Brightness: set to 3 (or 8 if already 3), read back, restore.
        b0 = before.get(P_BRIGHTNESS, 7)
        b1 = 8 if b0 == 3 else 3
        r = await self.settings_request(MSG_BRIGHTNESS, f"brightness={b1}", byte_param(P_BRIGHTNESS, b1))
        await self.pause(f"brightness should change to level {b1}", 4)
        r = await self.settings_request(MSG_BRIGHTNESS, "brightness?")
        got = byte_params(r, {P_BRIGHTNESS}).get(P_BRIGHTNESS) if r else None
        self.result("brightness", got == b1, f"set {b1}, read {got}")
        await self.settings_request(MSG_BRIGHTNESS, f"brightness={b0} (restore)", byte_param(P_BRIGHTNESS, b0))

        # Display toggles (msg 6): flip each, read back, restore.
        for pid, label in ((P_AOD, "always-on display"), (P_RAISE_WAKE, "raise to wake"),
                           (P_TOUCH_WAKE, "touch to wake"), (P_AUTO_BRIGHTNESS, "auto brightness")):
            v0 = before.get(pid)
            if v0 is None:
                self.result(label, None, "not in full settings")
                continue
            await self.settings_request(MSG_DISPLAY, f"{label}={1 - v0}", bool_param(pid, not v0))
            if pid == P_AOD:
                await self.pause(f"always-on display turned {'ON' if not v0 else 'OFF'} (lower the wrist)", 6)
            r = await self.settings_request(MSG_DISPLAY, f"display? ({label})")
            got = byte_params(r, {pid}).get(pid) if r else None
            self.result(label, got == 1 - v0, f"set {1 - v0}, read {got}")
            await self.settings_request(MSG_DISPLAY, f"{label}={v0} (restore)", bool_param(pid, bool(v0)))

        # Screen timeout (msg 7, 2-byte setter, 1-byte reply).
        t0 = before.get(P_TIMEOUT, 15)
        t1 = 7 if t0 != 7 else 10
        await self.settings_request(MSG_DISPLAY_LIST, f"timeout={t1}s", short_param(P_TIMEOUT, t1))
        r = await self.settings_request(MSG_DISPLAY_LIST, "timeout?")
        got = byte_params(r, {P_TIMEOUT}).get(P_TIMEOUT) if r else None
        self.result("screen timeout", got == t1, f"set {t1}s, read {got} (band had {t0}s)")
        await self.settings_request(MSG_DISPLAY_LIST, f"timeout={t0}s (restore)", short_param(P_TIMEOUT, t0))

        # Vibration strength (msg 3).
        v0 = before.get(P_VIBRATION, 0)
        await self.settings_request(MSG_VIBRATION, f"vibration={1 - v0}", bool_param(P_VIBRATION, not v0))
        r = await self.settings_request(MSG_VIBRATION, "vibration?")
        got = byte_params(r, {P_VIBRATION}).get(P_VIBRATION) if r else None
        self.result("vibration strength", got == 1 - v0, f"set {1 - v0}, read {got}")
        await self.settings_request(MSG_VIBRATION, f"vibration={v0} (restore)", bool_param(P_VIBRATION, bool(v0)))

        # Double press: read only (action ids are learned from the reply, not guessed).
        r = await self.settings_request(MSG_ADVANCED, "advanced?")
        self.result("double-press read", r is not None, f"reply {r.hex() if r else None}")

        # Wrist and button side (msg 10): flip, check with full settings, restore.
        for pid, label in ((P_WRIST, "wrist side"), (P_BUTTON, "button side")):
            v0 = before.get(pid)
            if v0 is None:
                self.result(label, None, "not in full settings")
                continue
            await self.settings_request(MSG_ORIENTATION, f"{label}={1 - v0}", bool_param(pid, not v0))
            got = (await self.read_full(f"full-settings ({label})")).get(pid)
            self.result(label, got == 1 - v0, f"set {1 - v0}, read {got}")
            await self.settings_request(MSG_ORIENTATION, f"{label}={v0} (restore)", bool_param(pid, bool(v0)))

        # Sleep and theatre mode: sent as responses; check with the mode request.
        for mid, pid, label in ((MSG_SLEEP_MODE, P_SLEEP_ON, "sleep mode"), (MSG_THEATRE_MODE, P_THEATRE_ON, "theatre mode")):
            r = await self.settings_request(mid, f"{label}?")
            v0 = byte_params(r, {pid}).get(pid) if r else None
            await self.send(SVC_SETTINGS, fixed_response(mid, bool_param(pid, True)), f"{label}=on")
            await self.pause(f"{label} should be ON (icon on the band)", 5)
            r = await self.settings_request(mid, f"{label}?")
            got = byte_params(r, {pid}).get(pid) if r else None
            self.result(label, got == 1, f"was {v0}, read {got} after ON")
            await self.send(SVC_SETTINGS, fixed_response(mid, bool_param(pid, bool(v0))), f"{label}={v0 or 0} (restore)")

        after = await self.read_full("full-settings (after restore)")
        changed = {SETTING_NAMES.get(k, k): (before.get(k), v) for k, v in after.items() if before.get(k) != v}
        self.result("everything restored", not changed, f"differences: {changed}" if changed else "")

    async def run_faces(self) -> None:
        await self.send(SVC_FACE, FACES_ALL, "faces-all")
        r = await self.wait_for(SVC_FACE, lambda m: m[:1] in (b"\xc0", b"\x40", b"\xc1", b"\x41"), 8)
        faces = parse_faces(r) if r else None
        if not faces:
            await self.send(SVC_FACE, FACES_INSTALLED, "faces-installed")
            r = await self.wait_for(SVC_FACE, lambda m: m[:1] in (b"\x41", b"\xc1"), 8)
            faces = parse_faces(r) if r else None
        self.summary["faces"] = faces
        self.result("list watch faces", bool(faces), f"{len(faces or [])} faces: {faces}")
        if not faces:
            return
        cur = next((f for f in faces if f["current"]), None)
        other = next((f for f in faces if not f["current"] and f["id"] and f["style"] is not None), None)
        if not cur or not other:
            self.result("switch watch face", None, "need a current face and one other")
            return
        await self.send(SVC_FACE, face_select(other["id"], other["style"]), f"face={other['id']}")
        r = await self.wait_for(SVC_FACE, lambda m: m[:1] == b"\x43", 8)
        await self.pause(f"watch face should switch to {other['name'] or other['id']}", 6)
        self.result("switch watch face", r is not None and r[2] == other["id"], f"reply {r.hex() if r else None}")
        await self.send(SVC_FACE, face_select(cur["id"], cur["style"]), f"face={cur['id']} (restore)")
        await self.wait_for(SVC_FACE, lambda m: m[:1] == b"\x43", 8)

    async def run_goals(self) -> None:
        seen = dict(self.summary.get("goal_observations", []))
        self.note(f"   Band goals seen in its health data: {seen or 'none'}")
        steps, minutes, calories = self.goal_targets
        cal = seen.get(0x7C, calories)
        self.health_seq = (self.health_seq % 0xFFFF) + 1
        seq = self.health_seq
        now = time.time()
        off_ms = time.localtime(now).tm_gmtoff * 1000
        await self.send(SVC_HEALTH, goals_request(seq, steps, minutes, cal, int(now * 1000), off_ms),
                        f"goals steps={steps} minutes={minutes} calories={cal}")
        r = await self.wait_for(SVC_HEALTH, lambda m: goals_result(m, seq) is not None, 10)
        ok = goals_result(r, seq) if r else None
        await self.pause(f"band's daily goals should now be {steps} steps / {minutes} active min", 4)
        self.result("set goals", ok, f"reply {r.hex() if r else None}")

    async def run_find_band(self) -> None:
        await self.send(SVC_CALL, bytes([0x08, 1]), "call-enable")
        await self.send(SVC_CALL, call_contact("Find my band", int(time.time() * 1000)), "find-band contact")
        await self.send(SVC_CALL, bytes([0x03, 1]), "ring")
        await self.pause("band should RING as an incoming call 'Find my band'", 10)
        await self.send(SVC_CALL, bytes([0x03, 0]), "ring stop")
        self.result("find my band ring", None, "owner confirms whether it rang and stopped")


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
        session.test_settings = args.settings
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
        for name, ok in summary.get("settings_results", {}).items():
            print(f"  {name:<22} {'OK' if ok else 'FAILED' if ok is False else 'check on band'}")
        print(f"Full log:         {log_path}")
        session.note("RESULT " + json.dumps(summary, default=str))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--selftest", action="store_true", help="run offline checks and exit")
    ap.add_argument("--address", help="Bluetooth address of the band (skip scanning)")
    ap.add_argument("--pair", action="store_true", help="ask Windows to pair before talking")
    ap.add_argument("--settings", action="store_true", help="Cycle 7: test settings, faces, goals, find band")
    args = ap.parse_args()
    if args.selftest:
        return selftest()
    return asyncio.run(main_live(args))


if __name__ == "__main__":
    sys.exit(main())
