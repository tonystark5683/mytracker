# Screen: Band settings

Status: Design approved (Midnight Pop, 2026-12-26)
Route: `/band-settings` (`mobile/src/app/(home)/band-settings.tsx`), opened from Settings → My band → Band settings (D-087)
Features: [band-settings](../features/band-settings.md), [band-connection](../features/band-connection.md)
Design: `design/e-midnight-pop.html`, screen 7

## Layout

Built in Cycle 7 (D-088), calm cards only:
- **Display:** brightness − 5 + (1–10, disabled while auto brightness is on), auto brightness, always-on display (with battery hint), raise to wake, touch to wake, screen timeout 4/7/10/15/30 s.
- **Vibration:** Normal (0) / Strong (1) (D-091).
- **Wear:** wrist Left/Right, button side Left/Right.
- **Watch face:** chips for the faces on the band, current one ticked.
- **Find my band:** Ring my band / Stop ringing (stops by itself after 30 s).
Left out: sleep and theatre mode (D-086), double press (D-091), heart-rate settings (later, D-079). Goals are edited in Settings → Daily goals (D-089).

## States

- Connected: a change shows at once with "Saving…", then the band's own value (read back with read-all). If the band reports something else or nothing in 6 s: "The band didn't confirm the last change."
- Disconnected: last values from the phone's settings table (`band.settings`, `band.faces`), greyed out, with "Connect your band to change settings" (D-090).

## Animation

Toggles spring; slider follows the finger. All turned off by iOS Reduce Motion.

## Interactions

Each change writes to the band and reads back.

## Accessibility

- VoiceOver labels on every value, chart and toggle.
- Touch targets at least 44 pt.
- Charts say values in labels and tooltips, never by colour alone.

## Files

- `mobile/src/app/(home)/band-settings.tsx` (page, `usePendingSettings`)
- `mobile/src/components/ui/stepper.tsx` (− value + control)
- `mobile/src/band/band-link.ts` (`bandSettings`, `faces`, `changeSetting`, `selectFace`, `findBand`)

## History

| Date | Change |
|---|---|
| 2026-12-26 | Designed in the HTML preview |
| 2026-12-26 | Approved in Midnight Pop style |
| 2026-12-27 | Built as its own page from Settings (Cycle 7) |
| 2026-12-27 | Band settings: Weather card (Allow location / Refresh) and Tiles → `band-tiles.tsx` (↑ ↓ Hide / Show, Save, Undo; max 8). Owner checked tiles and weather (Cycle 8, [band-extras](../features/band-extras.md)) |
