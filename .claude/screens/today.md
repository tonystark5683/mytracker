# Screen: Today

Status: Design approved (Midnight Pop, 2026-12-26)
Route: to be decided in Cycle 1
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

## Files

None yet.

## History

| Date | Change |
|---|---|
| 2026-12-26 | Designed in the HTML preview |
| 2026-12-26 | Approved in Midnight Pop style |
