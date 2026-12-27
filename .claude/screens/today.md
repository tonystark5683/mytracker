# Screen: Today

Status: Built 2026-12-26 (Cycle 2 task 4), waiting for the iPhone check
Route: `mobile/src/app/(home)/(tabs)/index.tsx` → `/` (first tab, "Today")
Features: [band-connection](../features/band-connection.md), [health-data](../features/health-data.md), [data-sync](../features/data-sync.md)
Design: `design/e-midnight-pop.html`, screen 2

## Layout

Date and band battery pill; activity rings (steps, active minutes, sleep) with values; cards for heart rate, SpO2, stress, calories; last sync time; tab bar.

## States

Loading, no data yet, band disconnected (shows last known values with time).

## Animation

Rings draw in (1.4 s, staggered); numbers count up (0.9 s); cards rise in; heart icon beats. All turned off by iOS Reduce Motion.

## Interactions

Pull down to sync; tap a card to open its detail screen.

## Accessibility

- VoiceOver labels on every value, chart and toggle.
- Touch targets at least 44 pt.
- Charts say values in labels and tooltips, never by colour alone.

## Built (Cycle 2)

- Header: greeting + date, band battery chip (when known), gear button (44 pt) → Settings (D-045).
- Status line: connected + synced N min ago / connecting / not connected (pull to retry) / no band yet.
- Pop hero: three rings drawn with react-native-svg + Reanimated (steps / 10,000, active minutes / 30, sleep / 8 h; D-044) and their values; distance next to steps.
- Four punch tiles: Heart (latest bpm, today's range), Blood oxygen, Stress (/100), Calories (inverted, from steps). "—" + "No reading yet" when the band hasn't sent one.
- Pull to refresh = `band.sync()` (new data request, or reconnect). The app also reconnects to the remembered band on open (D-046).
- Not yet: count-up numbers, the streak sticker (needs history), tapping a tile to open a detail screen (detail screens come later).

## Files

| File | Role |
|---|---|
| `mobile/src/app/(home)/(tabs)/index.tsx` | The screen |
| `mobile/src/components/ui/rings.tsx` | Animated activity rings |
| `mobile/src/components/ui/punch-tile.tsx` | Punch tile (and inverted variant) |
| `mobile/src/health/store.ts` | `todaySummary` (incl. active minutes) |
| `mobile/src/health/goals.ts` | Daily goals |

## History

| Date | Change |
|---|---|
| 2026-12-26 | Designed in the HTML preview |
| 2026-12-26 | Approved in Midnight Pop style |
| 2026-12-26 | Built with real data from the phone's store (Cycle 2) |
| 2026-12-27 | Band status pill under the greeting replaces the battery chip and status line (D-095): ● connected · battery · synced X ago (tap → Band settings); pulsing dot while connecting; ○ not connected · tap to reconnect; Bluetooth off; no band yet → Band tab. `components/band-status-pill.tsx`, text in `band/pill-info.ts` (tested) |
| 2026-12-27 | Battery chip back next to the gear; pill without battery (D-097). Owner checked pill: connected and Bluetooth-off states |
| 2026-12-27 | Editable tiles (D-109): hold to edit (wiggle), drag to reorder, − remove, + Add tile sheet; new tiles Resting HR, Distance, Band battery, Steps, Active, Sleep, Weather (place, temperature, high/low). "Your band is looking for this iPhone · Stop" banner (D-106). `components/today-grid.tsx`, `health/today-tiles.ts`. Owner checked. See [band-extras](../features/band-extras.md) |
