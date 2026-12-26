# Screen: Heart rate

Status: Design approved (Midnight Pop, 2026-12-26)
Route: to be decided in Cycle 1
Features: [health-data](../features/health-data.md)
Design: `design/e-midnight-pop.html`, screen 3

## Layout

Resting and max; Day/Week/Month switch; current bpm; line chart with area fill and gridlines at 60/100/140; zone bar (rest, light, hard) with labels.

## States

No readings yet; gaps when the band was off.

## Animation

Line draws in (1.8 s); switch slides; crosshair follows the finger. All turned off by iOS Reduce Motion.

## Interactions

Press and drag the chart for exact value and time.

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
