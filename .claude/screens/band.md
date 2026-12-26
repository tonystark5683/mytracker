# Screen: Band settings

Status: Design approved (Midnight Pop, 2026-12-26)
Route: to be decided in Cycle 1
Features: [band-settings](../features/band-settings.md), [band-connection](../features/band-connection.md)
Design: `design/e-midnight-pop.html`, screen 7

## Layout

Connection pill; brightness slider; toggles: always-on, raise to wake, continuous heart rate, high heart-rate alert; find my band; step goal; watch face switch.

## States

Disconnected (settings greyed out, last known values); saving.

## Animation

Toggles spring; slider follows the finger. All turned off by iOS Reduce Motion.

## Interactions

Each change writes to the band and reads back.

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
