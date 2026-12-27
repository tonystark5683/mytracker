# Screen: Steps and workouts

Status: Design approved (Midnight Pop, 2026-12-26)
Route: to be decided in Cycle 1
Features: [health-data](../features/health-data.md)
Design: `design/e-midnight-pop.html`, screen 5

## Layout

Week total; daily bars with the goal line labelled; distance and floors; workout list.

## States

No data; goal not set.

## Animation

Bars grow from the baseline, staggered by 60 ms. All turned off by iOS Reduce Motion.

## Interactions

Tap a bar for that day's steps and whether the goal was met.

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
| 2026-12-27 | Today selected when the page opens; days with steps get at least a 6 pt bar (D-101) |
