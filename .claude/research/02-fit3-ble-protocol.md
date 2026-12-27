# Research 02: Galaxy Fit3 Bluetooth protocol

Researched 2026-12-26. Main source: GokulArumugam/Fit3Bridge `docs/PROTOCOL.md` (ported from yuriyurin/Fit3-App, tested on firmware **R390XXU0AZA3**). Health details from firuva/FitBridge `docs/PROTOCOL.md` and allanarthur `docs/PROTOCOLO.md`.

**Status:** documented by others; **verified by us from a Windows PC on 2026-12-26** for handshake, setup/time, battery and the health exchange (see dev-cycles/cycle-01 test results). Owner's band: firmware **R390XXU0AZA3**, health protocol 301.

## Transport

- Plain Bluetooth LE GATT. **No app-level encryption** (Gokul, allanarthur). One unsourced claim of AES (sherutkarsh) conflicts with this; ignore unless we see encrypted bytes.
- iOS may show a system pairing prompt.

| | UUID |
|---|---|
| Service | `00001a1a-0000-1000-8000-00805f9b34fb` (0x1A1A). Use the full 128-bit form |
| Notify (band → phone) | `797ae4e9-2e58-4fe8-b48d-b5c79599fb9b` (enable CCCD 0x2902) |
| Write (phone → band) | `63e30bad-4206-4596-839f-e47cbf7a4b5d` |
| Bluetooth Classic RFCOMM (watch faces, firmware) | `db764ac8-4b08-7f25-aafe-59d03c27bae3`. **iPhone apps can't use it** |

ATT MTU must allow at least 108 bytes per write. iOS negotiates this itself.

## Handshake

1. Subscribe to the notify characteristic.
2. Band sends a 105-byte capability request: `data[0]=104`, `data[1]=0x14`. Transport MTU = `data[0x2c]<<8 | data[0x2d]`.
3. Phone sends back the same 105 bytes with `data[1]=0x15`, raw, not framed.
4. Session ready. If iOS restores a link that is already subscribed, the band won't resend this. Reuse the stored MTU.

## Framing (Samsung "SAP")

One BLE write or notification = one frame.

```
frame  = prefix | body | crc16(body)          CRC-16/ARC (poly 0xA001 reflected, init 0), big-endian
prefix = [len, len]                            if transport MTU < 256
       = [lenHi, lenLo, crc16(len) BE]         otherwise
body   = [flags, seq, svc, svc, payload…]      single (flags 0, seq 0x40) or first fragment (flags 0x02)
       = [flags, seq, payload…]                continue (0x04) / last (0x06)
```

Test vector (WatchInfo request, MTU 500): `000dc5c10040010101040200000005000e60ea`. Reassembly: one message at a time, at most 4096 bytes and 16 fragments.

## Message encoding

First byte = `format<<7 | type<<6 | messageId` (format 1 = variable, type 1 = response). Variable format: next byte = number of params. Each param = id + value: byte/bool 1 byte, short 2 LE, int 4 LE, long 8 LE, string = 1-byte length + UTF-8 (some fields use a 2-byte length). Responses are usually `0x40 | id`.

## Services (SAP service id)

| id | Used for |
|---|---|
| 1 | Setup, time, time zone, locale. Runs on every connect |
| 3 | Calls: ringing, missed calls |
| 5 | Weather |
| 6 | Watch faces: list, select, delete. Installing new ones needs RFCOMM |
| 7 | Notifications |
| 9 | Music control |
| 10 | **Health**: steps, heart rate, sleep, stress, SpO2 |
| 11 | Battery, language, display settings |
| 30 | File transfer control |

## Key messages (from Gokul PROTOCOL.md)

- **Setup (service 1):** WatchInfo `01 04 02 00 00 00 05 00 0e`, device status `02 01 00`, init settings `83 …` (locale, epoch time as ASCII, UTC offset, 24h flag), user agreement `84 01 01`. Time-sync vector: `830139000200030a313730303030303030300400302a0501`.
- **Battery (service 11):** request `02`; reply `42 05 <level> 06 <charging>`, for example `42 05 3a 06 00` = 58%.
- **Notifications (service 7):** capability request `0d` first. New notification `80 …` with sequence, app id, time, title (≤60 B), body (≤100 B), app name. Band acks `40 01 <seq> 0b 01`.
- **Calls (service 3):** enable `08 01`, contact info `82 07 …`, state `03 01` ringing / `03 02` answered / `03 00` ended, missed call `86 03 …`. A normal notification with category "call" only buzzes once.

## Health data (service 10)

- The band first sends a capability request on service 10 that must be answered before data requests work.
- Data types (firuva PROTOCOL.md §8, allanarthur PROTOCOLO.md): steps type 7, heart rate type 10, sleep types 16/17 with stages, stress type 19, SpO2 type 112. Missing acks make the band resend.
- **Verified on a real band only on Android, by firuva.** Nobody has published an iPhone verification yet. This is our biggest technical risk; it gets tested first (Cycle 1).
- Gadgetbridge testers report sleep counts that don't match the band (3 h vs 6 h) and over-counted active time. Compare our numbers with the band's own screen.

## iPhone limits

- No ANCS on the Fit3, so the band can't read iPhone notifications by itself. We forward them ourselves, only from triggers iOS gives us (Shortcuts automations for Messages and Mail).
- Call detection (CallKit observer) only works while our app is running. Gokul keeps the app alive with silent audio. No caller name; can't reject or silence.
- Background reconnect works (Gokul, verified). A force-quit app stops it.

## Verified on the owner's band (2026-12-26, from a PC)

- **Bonding is required**: subscribing to notify without pairing fails with "Insufficient Authentication". Pair first (Windows Settings worked; bleak's `pair()` failed). On iPhone, expect the system pairing prompt.
- Right after the handshake the band sends unsolicited messages on Location, Calendar, Notifications, Media, Widgets, Apps and Health. No replies to those were needed for setup to complete.
- The band starts the health exchange itself (GM capability `A2…`, wearable capability `A0…`, its own REQUEST_DATA `03 E0…`), then pushes SYNC_DATA. Observed data types 149, 134 and 5 after a reset; a 7,819-byte large payload arrived as 9 `3F` chunks.
- Our REQUEST_DATA was accepted (`43 E0 <seq> 04 02 01 01`).

## Health record layouts (read 2026-12-26 for Cycle 2)

From Fit3-App (GPL-3.0-only): `Fit3HealthCodec.kt`, `Fit3VitalCodec.kt`, `Fit3Sleep.kt` under `app/src/main/java/io/github/yuriyurin/fit3companion/protocol/`. FitBridge (proprietary) and allanarthur (GPL-3.0) agree on the summaries.

- **REQUEST_DATA has no data-type list.** Ours matches Fit3-App byte for byte; params 4/5 = 0 mean "full exchange", param 6 = end time. The band decides what to send; each SYNC_DATA (`82`) carries its type in byte 5, records from offset 6.
- Times: LE32 seconds since 1990-01-01 UTC (+631152000 for Unix).
- **Type 7 steps** (no length prefix, 58-byte records): start (id 1), steps (0x10, int32), distance m (0x11, float32), kcal (0x13, float32), running (0x14), walking (0x15), duration ms (0x16).
- **Types 10, 16, 19, 112**: each record `more(1) | len LE32 | TLV`.
  - 10 heart rate: 32 value, 33 min, 34 max (1 byte each, 25..250); 36 blob (minute bins, undecoded).
  - 19 stress: 96 value, 102 min, 103 max (0..100); 98 blob.
  - 112 SpO2: 169 value, 171 min, 172 max (50..100); 117 id; 175 blob.
  - 16 sleep episode: 1 start, 2 end, 83 score, 117 episode UUID.
- **Type 17 sleep stages** (no length prefix, exactly 8 fields): 1 start, 2 end, 82 stage (40001 awake, 40002 light, 40003 deep, 40004 REM), 85 episode UUID. Sleep total = union of non-awake stages when they cover the episode, else start→end (overstates). Fit3-App fixed an undercount by adding all episodes of the day.
- Not documented anywhere: types 5, 134, 149 (we receive them), 23 calories, 126 activity summary, 141 floors, 147 pedometer summary.
- Fit3-App acks only after the data is stored, so the band doesn't lose data the phone didn't keep.

## Open questions to test

1. Does our band need a reset to pair with the iPhone? (Gokul: yes. allanarthur: only if it was paired to Android.) The owner agreed to reset.
2. Does health sync work over BLE on iOS?
3. Is pairing (bonding) required, and does iOS prompt?
4. Does our firmware match R390XXU0AZA3? Read it from WatchInfo.

## Find my phone (verified 2026-12-27, owner's band)

Service 2. When the owner tapped Find My Phone → Start on the band, it sent `00`; Stop sent `01` (twice, same pattern). No reply needed known yet.

## Weather, tiles, faces (Cycle 8 research, 2026-12-27)

- Weather: service 5, Fit3-App `Fit3WeatherCodec.kt` (band requests kind 0/1, answer = Samsung SAWeatherMessageData WEATHER_INFO, Samsung WXCode icons; Open-Meteo data).
- Tiles and apps order: Fit3-App `Fit3OrderCodecs.kt` (services 15 and 24; Tiles reply uses a request/fixed header on AZA3, Apps a response/variable one). Band sends its widget list at connect (`widgets 0001…`).
- Calendar: service 8; the band sends `0c`, `0d`, `07 11 00…` at connect; no public reply format.
- Installing new watch faces, media files, firmware: Bluetooth Classic RFCOMM only (Fit3-App `BandFileManager.kt`; Fit3Bridge STATUS P4): not possible from an iPhone app.

## Sources

- [Fit3Bridge PROTOCOL.md](https://github.com/GokulArumugam/Fit3Bridge/blob/main/docs/PROTOCOL.md) and [STATUS.md](https://github.com/GokulArumugam/Fit3Bridge/blob/main/docs/STATUS.md)
- [yuriyurin/Fit3-App](https://github.com/yuriyurin/Fit3-App)
- [firuva/FitBridge PROTOCOL.md](https://github.com/firuva/FitBridge/blob/main/docs/PROTOCOL.md)
- [allanarthur PROTOCOLO.md](https://github.com/allanarthur/smartwatch_fit3/blob/main/docs/PROTOCOLO.md)
- [Gadgetbridge issue #5035](https://codeberg.org/Freeyourgadget/Gadgetbridge/issues/5035)
