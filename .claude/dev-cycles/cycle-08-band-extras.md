# Cycle 08: Information on the band (tiles, weather, find my phone, music)

Dates: from 2026-12-27
Branch: `feature/band-extras` (from `main` after PR #4)
Status: **In progress** (approved 2026-12-27: owner chose approach A "tiles first, then one build", and asked to keep building and testing in parallel)

## Goal

The band shows and does more for the owner at a glance: choose and order its tiles, show the weather where the owner is, ring the iPhone from the band, and control YouTube Music from the band's music screen.

## Why

Owner (2026-12-27): wants information on the band like other band apps; custom/photo faces are impossible from an iPhone (new faces need Bluetooth Classic, D-105).

## Non-goals

- New or photo watch faces (impossible on iPhone).
- Song titles on the band (iOS doesn't let apps read other apps' now-playing info, D-108).
- Calendar on the band and heart-rate settings: later, from an Android capture (D-079).

## Approaches (decided)

- **A, chosen:** tiles first (no native code, testable on the current dev build), then weather + find my phone + music experiment in one dev build after the owner's battery reading on the Release build.
- B: a music-only experiment build first (two builds, would disturb the battery test).
- C: everything first, then one build (nothing testable until then).

## Protocol facts

- Tiles (service 15, Fit3-App `Fit3OrderCodecs.kt` `Fit3WidgetsCodec`): read `00`; band list `00 01 <total> (03 <id> 02 <order>)…`, order `ff` = hidden; set `01 01 <count> (03 <id> 02 <order>)…`. Owner's band (connect log): 19 tiles, shown 1–8 = Activity 23, Exercise 21, Sleep 28, Weather 2, Events 8, Music 6, Heart 25, Cycle 24. Max 8 shown (Samsung).
- Weather: service 5 (`Fit3WeatherCodec.kt`), band asks; Open-Meteo data, Samsung WXCode icons.
- Find my phone: service 2, band sends `00` start / `01` stop (D-106).
- Music: service 9 (`Fit3MediaCodec.kt`); iPhone side `MRMediaRemoteSendCommand` (private, D-108), state from `isOtherAudioPlaying`.

## Plan

| # | Task | Native? | Test |
|---|---|---|---|
| 1 | Tiles codec (read, set) + session wiring + Band → Tiles page (show/hide, reorder, max 8) | No | Unit tests; owner on the dev build |
| 2 | Weather codec + Open-Meteo fetch + current location (`expo-location`), answer the band's request | expo-location | Unit tests; owner after the build |
| 3 | Find my phone: answer service 2, ring the iPhone (loud, also on silent) until stopped on the band or in the app | Swift sound | Unit tests; owner after the build |
| 4 | Music experiment: band music screen ↔ MediaRemote play/pause/next/previous; playing state | Swift | Owner after the build; dropped if it fails |
| 5 | One dev build (after the battery reading), owner tests 2–4 | | |
| 6 | Reviews, docs, learning.html | | |

## Log

- 2026-12-27: Research: faces need Bluetooth Classic (impossible); weather/tiles codecs in Fit3-App; owner's find-my-phone test → service 2 `00`/`01`; calendar format unknown. Music researched by three agents (D-108). Owner chose approach A.
- 2026-12-27: Task 1 in code: `protocol/tiles.ts` (read/parse/set, max 8, hidden = `ff`), session `requestTiles`/`setTiles` (+ read back) and the band's own list at connect, band-link state `tiles` (remembered as `band.tiles`, cleared with the band), page `band-tiles.tsx` (↑ ↓ Hide / Show, Save, Undo) from Band settings → Tiles. 155 tests, tsc, lint, bundle OK. Waiting for the owner's test on the dev build.
- 2026-12-27: Owner: **tiles work** (new order on the band). Bug: saving in the app after a change made on the band stayed on "Saving…" → fixed: the band's newest list wins (save remembers its base list; 8 s timeout; note when the band changed it).
- 2026-12-27: Owner asked for editable Today tiles (D-109): `health/today-tiles.ts` (ids, defaults, move, nearest cell, storage; 5 tests), `components/today-grid.tsx` (long-press to edit, wiggle, pan after 180 ms to reorder with LinearTransition, − remove, + Add tile; VoiceOver actions), Today screen edit bar + Add sheet; `GestureHandlerRootView` at the root. Release build 52093426833 from `main` succeeded and passed the IPA checks (bundle, no dev launcher, Send to band intent, no secrets).
- 2026-12-27: **Owner: Today tiles work** (hold to edit, drag, remove, add). 160 tests.
- 2026-12-27: Task 2 weather in code: `protocol/weather.ts` (request kinds, WEATHER_INFO reply, Samsung icons; 5 tests), `weather/open-meteo.ts` (URL with coordinates rounded to 2 decimals, parsing; 3 tests), `weather/weather-service.ts` (when-in-use location, last-known fix, iOS reverse geocode for the place name, saved forecast `weather.cache`, last coordinates `weather.coords`; loads expo-location only if the build has it, else status `needs-build`), session `weather-request` + `sendWeather`, band-link answers the band and sends a forecast after the health channel is ready (≤ 3 h old), Band settings Weather card (Allow location / Refresh), Today Weather tile. `expo-location` added (+ app.json permission text) → needs the Cycle 8 build. 169 tests.
- 2026-12-27: Tasks 3–4 in code. Find my phone: session `find-phone` (service 2 `00`/`01`), Swift `Fit3PhoneRinger` (generated 1.4 kHz beeps through media audio so the silent switch doesn't mute it, vibration every 1.5 s, 60 s limit, keeps the keep-alive's audio session), `ringPhone`, Today "Your band is looking for this iPhone · Stop" banner. Music: `protocol/media.ts` (Fit3-App ids: app count, metadata "iPhone music", playback state, app info, capability/volume; RELEASED ignored; 6 tests), session `onMedia` (announces the player once when the band's music screen opens), `media-remote` → Swift `Fit3MediaRemote` (dlopen MediaRemote, `MRMediaRemoteSendCommand` 2/4/5/1) → playing/paused from `isOtherAudioPlaying` 0.5 s and 1.5 s later; volume not possible. JS guards for builds without the new native functions. 178 tests, tsc, lint, bundle OK. Swift not compiled yet (needs the build).

- 2026-12-27: Dev build run 52100793610 (feature/band-extras) **succeeded** (Swift compiled). Owner on the iPhone: **weather works** (Bengaluru 20 °C, band and Today tile), **find my phone works**, **music works with YouTube Music** (play/pause, next, previous), **call alert shows**. Sound slider on the band did nothing (log: `07 01 02|03 02 01000000`, one message per slider step).
- 2026-12-27: BUG-014 fixed: steps/heart rate stopped updating in the evening (parsers capped at 128 records; the band sends the whole day in one message). Cap 10,000; tests parse 1,440 records. JS only.
- 2026-12-27: Owner chose to try the volume slider (D-110): `parseVolumeControl` / `volumeTarget` (Fit3-App actions 1 set, 2 up, 3 down, 4 mute, 5 unmute), session `media-volume` + `setPhoneVolume` (real iPhone volume on the band's 0..16 scale), Swift `Fit3Volume` (hidden MPVolumeView slider, `outputVolume`). Needs the next build. 183 tests, tsc, lint OK.

- 2026-12-27: Owner: no build for now, finish Cycle 8. Code review (high): 5 findings + 2 privacy notes, all fixed (BUG-015). Security review: no vulnerabilities. Feature doc [band-extras](../features/band-extras.md); Today and Band screen docs updated. 183 tests, tsc, lint OK. Still open: one dev build to test volume + the Swift review fixes, then merge to `main`.

- 2026-12-27: Notifications research (owner: WhatsApp, Teams, Outlook with name + message, quick replies): 4 research tracks, report [research/07](../research/07-iphone-notifications.md). No app can read other apps' notifications on iOS 18.7; band has no ANCS (owner checked). Owner rejected the paid / extra-device / PC / ban-risk routes and work apps (D-111, D-112). Next: missed-call alert + SMS quick replies (D-114).
- 2026-12-27: Throwaway test (D-113) written: `targets/screen-reader` broadcast-upload extension (`@bacons/apple-targets` 5.0.0; Vision text recognition ~1 frame/s, banner = title next to "now" + up to 2 lines below, app guessed from the icon colour, sent as JSON over 127.0.0.1:47391; no App Group needed), Swift `Fit3BannerListener` (loopback only) → `onBanner` → band-link sends it with the alert switches and quiet hours (log shows only the app). Also fixed a lint error from the review fix (health-ready called `apply` before it was declared; now uses `volumeRef`). 183 tests, tsc, lint OK. Needs the next build.

- 2026-12-27: Owner: screen recording all day would drain the battery → screen-reader test **dropped** and removed (D-113). WhatsApp/Teams/Outlook closed for this iPhone (D-111). Lint fix kept. Next: decode the band's unread health data types (5, 134, 141, 149).

## Test results

- Unit tests:
- Device checks: dev build 52100793610: weather, find my phone, music buttons, call alert OK (owner, 2026-12-27); volume needs the next build; BUG-014 fix checked (steps match the band).
- Reviews: code review (high) 5 + 2 findings fixed (BUG-015); security review clean (2026-12-27).
