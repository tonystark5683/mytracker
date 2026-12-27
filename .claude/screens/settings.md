# Screen: Settings

Status: Built 2026-12-26 (Cycle 2), waiting for the iPhone check
Route: `mobile/src/app/(home)/settings.tsx` → `/settings`, a stack page above the tabs, opened from Today's gear button
Features: [auth](../features/auth.md), [band-connection](../features/band-connection.md), [health-data](../features/health-data.md)
Decision: D-045

## Layout

Calm cards only (no punch, no gradient):

1. **Account**: signed-in email (Clerk), Sign out (asks first; health data stays on the phone).
2. **Daily goals**: − value + steppers for steps (1,000–50,000 by 500), active minutes (30–360 by 5), sleep (4–12 h by 30 min); defaults 10,000 / 30 / 8 h (D-044). Steps and active minutes also go to the band (D-089, D-080). My band card has a **Band settings** button → `/band-settings`.
3. **My band**: remembered band name, status, Reconnect (when not connected), Forget this band (asks first; stops auto-reconnect, keeps data).
4. **Personal health info**: height (cm, 100–250), weight (kg, 25–300), birth year (1900–this year). Saved to the phone's `settings` table when you leave a field; out-of-range values show an error and aren't saved. Not sent to the band yet.
5. **Error log** (D-049): number of saved errors, the latest one, Share error log, Clear (asks first). Errors come from the global handler and the signed-in screens' error boundary.
6. **About**: app version, "data stays on this phone", not made by Samsung, credits Fit3-App and Fit3Bridge (GPL-3.0).

## Accessibility

Rows read as "label: value"; touch targets ≥ 44 pt; inputs have labels with units; errors in text, not colour only.

## History

| Date | Change |
|---|---|
| 2026-12-26 | Built (owner asked for a page for account details and sign-out) |
| 2026-12-26 | Owner accepted it from the iPhone screenshot; Error log card added |
| 2026-12-27 | Goals editable; Band settings button (Cycle 7) |
