# Screen: Pairing

Status: Design approved (Midnight Pop, 2026-12-26)
Route: to be decided in Cycle 1
Features: [band-connection](../features/band-connection.md)
Design: `design/e-midnight-pop.html`, screen 1

## Layout

Title and model; animated band with pulsing rings while searching; 3-step checklist (reset band, Bluetooth on, accept pairing); button showing the search state.

## States

Searching, found, pairing, paired, failed (with retry and help).

## Animation

Rings pulse outward every 0.8 s while searching; checklist ticks spring in. All turned off by iOS Reduce Motion.

## Interactions

First run only, and from Band → Pair again.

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
