# Screen: Band lab (debug)

Status: Built, waiting for device test (Cycle 1, task 5), 2026-12-26
Route: `mobile/src/app/(home)/band-lab.tsx` → `/band-lab` (second tab, "Band")
Features: [band-connection](../features/band-connection.md), [health-data](../features/health-data.md)
Design: Midnight Pop calm cards + one Pop hero + punch buttons. Temporary debug screen; the real Band settings screen replaces it later.

## Layout

Title "Band lab"; Pop hero with connection status (and why, if failed); when not connected: punch button "Scan for my band" and a list of found bands (tap to connect); when connected: 2×2 cards (battery, steps today, firmware, health status), punch button "Get steps", small buttons "Set time", "Battery", "Disconnect"; protocol log card (last 60 lines, Share button for the full log).

## Data

| Element | Source |
|---|---|
| Status, devices | `Fit3Ble` events `onBluetooth`, `onDevice`, `onConnection` |
| Battery, firmware, steps, health | `BandSession` events via `useBandLink` (`src/band/band-link.ts`) |
| Steps today | `totalSteps(all intervals, from local midnight)` |

## States

- Expo Go / web: "Needs the MyTracker build" (native module missing).
- Bluetooth off / not allowed: shown in the hero.
- Connecting: "accept pairing if asked" (iOS pairing prompt appears when notifications are enabled).
- Failed / disconnected: message from iOS shown in the hero.

## Files

`mobile/src/app/(home)/band-lab.tsx`, `mobile/src/band/band-link.ts`, `mobile/src/components/app-tabs.tsx` (+ `.web.tsx`).

## History

| Date | Change |
|---|---|
| 2026-12-26 | Built (replaced the starter's Explore tab) |
| 2026-12-27 | Now the **Band** page (D-102): title Band, hero with the band's name and status, tiles, Band settings + Find my band; Get steps, Set time, Battery, Disconnect, Settings test and the protocol log in a collapsed Developer tools card (log only updates while open) |
