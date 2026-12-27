# Feature: Information on the band (tiles, weather, find my phone, music, volume)

Status: Building (Cycle 8; all but volume checked on the iPhone 2026-12-27)
Screens: [today](../screens/today.md), [band](../screens/band.md), [band-lab](../screens/band-lab.md)
Cycle: [cycle-08](../dev-cycles/cycle-08-band-extras.md). Decisions D-105..D-110.

## What it does

The band's swipe tiles can be shown, hidden and reordered from the iPhone, and the Today tiles can be chosen and arranged by holding and dragging. The band shows the weather for where the iPhone is. Find My Phone on the band rings the iPhone, even on silent. The band's music screen controls whatever plays on the iPhone (YouTube Music included): play/pause, next, previous, and its sound slider changes the iPhone's volume.

## How it works

- **Tiles** (service 15): read `00`, band list `00 01 <total> (03 <id> 02 <order>)…` (`ff` = hidden), set `01 01 <count> …`, max 8 shown. The band's own list at every connection; the band's newest list wins over a save in progress.
- **Today tiles** (D-109): ids in `health/today-tiles.ts`, saved as `today.tiles`; long-press 450 ms → edit mode, pan after 180 ms reorders.
- **Weather** (service 5, D-107): band asks `00` / `01 01 01`; the app answers `c1 …` (Fit3-App layout). Forecast from Open-Meteo with coordinates rounded to 2 decimals (~1 km); place name from the iOS geocoder; saved forecast `weather.cache` as fallback. Sent after the health channel is ready if older than 3 h. With location off nothing is sent to Open-Meteo.
- **Find my phone** (service 2, D-106): `00` start, `01` stop → Swift `Fit3PhoneRinger` (1.4 kHz beeps through media audio, vibration every 1.5 s, 60 s limit). Today shows a Stop banner.
- **Music** (service 9, D-108): the app announces one player "iPhone music" when the band's music screen opens; buttons (PRESSED only) → private `MRMediaRemoteSendCommand` (2 toggle, 4 next, 5 previous, 1 stop); playing/paused from `isOtherAudioPlaying`.
- **Volume** (D-110): `07 01 <action> 02 <LE32 value>` (1 set, 2 up, 3 down, 4 mute, 5 unmute) → hidden `MPVolumeView` slider on a 0..16 scale; the real volume (`outputVolume`, audio session activated first) is reported with `55 …` after health-ready and 400 ms after the slider stops.
- Protocol notes: [research/02](../research/02-fit3-ble-protocol.md).

## Files

| File | Role |
|---|---|
| `mobile/src/band/protocol/tiles.ts` | Tiles codec |
| `mobile/src/band/protocol/weather.ts` | Weather request/reply codec, Samsung icons |
| `mobile/src/band/protocol/media.ts` | Music + volume codec |
| `mobile/src/band/protocol/session.ts` | Events `tiles`, `weather-request`, `find-phone`, `media-remote`, `media-screen`, `media-volume`; `setTiles`, `sendWeather`, `setMusicPlaying`, `setPhoneVolume` |
| `mobile/src/band/band-link.ts` | Wiring to Swift and the weather service |
| `mobile/src/weather/open-meteo.ts`, `weather-service.ts` | Forecast fetch, location, cache |
| `mobile/src/health/today-tiles.ts`, `components/today-grid.tsx` | Editable Today tiles |
| `mobile/src/app/(home)/band-tiles.tsx` | Band tiles page |
| `mobile/modules/fit3-ble/ios/Fit3Extras.swift` | `Fit3PhoneRinger`, `Fit3MediaRemote`, `Fit3Volume` |

## Tests

- Unit tests: `tiles.test.ts`, `weather.test.ts`, `open-meteo.test.ts`, `media.test.ts` (owner's slider bytes), `today-tiles.test.ts`, `session.test.ts`.
- Device checks (2026-12-27, dev build 52100793610): tiles reorder on the band; Today tiles hold/drag/remove/add; weather Bengaluru 20 °C on band and Today; find my phone rings and stops; YouTube Music play/pause, next, previous. Volume: next build.

## Regression checklist

- [ ] Reorder band tiles in the app, then change them on the band: the app shows the band's list, no endless "Saving…"
- [ ] Today: hold a tile, drag, remove, add; order survives a restart
- [ ] Band weather screen shows the current place and temperature; Location off → nothing new fetched
- [ ] Find My Phone on the band rings the iPhone on silent; Stop on the band and on Today ends it
- [ ] Band music buttons control YouTube Music (app open and in the background)
- [ ] Band sound slider changes the iPhone volume and starts at the real volume
- [ ] Protocol log shows no place name or weather payload

## Limits and known issues

- Song title and artist can't be read on iOS; the band shows "iPhone music".
- MediaRemote and the hidden volume slider are private/unsupported routes; an iOS update may break them (JS guards keep the app working).
- Volume in the background is unproven.
- Calendar (service 8) needs an Android capture (D-079).

## History

| Date | Change | Cycle |
|---|---|---|
| 2026-12-27 | Tiles, Today tiles, weather, find my phone, music; volume (D-110); review fixes (BUG-015) | 8 |
