# Screen: Sleep

Status: Design approved (Midnight Pop, 2026-12-26)
Route: to be decided in Cycle 1
Features: [health-data](../features/health-data.md)
Design: `design/e-midnight-pop.html`, screen 4

## Layout

Bed and wake times; total and score; stage timeline (awake, REM, light, deep) with time axis; stage totals bar with labelled legend; note that stages need testing.

## States

No sleep recorded; stages unavailable (show total only).

## Animation

Each stage segment wipes in across the night. All turned off by iOS Reduce Motion.

## Interactions

Tap a segment for its length; swipe for previous nights.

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
| 2026-12-27 | Main (longest) sleep in the hero with stages; other sleeps in a Naps card with Total sleep (= Today); old "still being checked" note removed (D-100, BUG-012, D-098) |
