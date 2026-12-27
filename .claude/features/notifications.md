# Feature: Notifications to the band

Status: Planned
Requirements: R-20, R-21, R-23
Screens: [alerts](../screens/alerts.md)

## What it does

Sends messages and mail to the band, using iOS Shortcuts automations to trigger our app, plus a test buzz.

## How it works (plan)

- App Intent "Send to Galaxy Fit3" that Shortcuts can run in the background.
- Owner sets up Shortcuts automations: Message received → Send to Galaxy Fit3; Email → same.
- Service 7: capability request `0d`, then new notification `80 …` (title ≤60 B, body ≤100 B); wait for ack.

Protocol details: [research/02](../research/02-fit3-ble-protocol.md).

## Files

None yet. List every file here when it's created.

| File | Role |
|---|---|

## Tests

Unit tests:
- Notification encoder against Fit3Bridge vectors
- Text over the byte limits is cut cleanly at a UTF-8 boundary

Device checks (iPhone XR with the band):
- Test buzz shows on band
- An SMS shows on the band with the app in the background
- Long Hindi or emoji text doesn't break

## Regression checklist

Filled in when built.

## Limits and known issues

No WhatsApp or other apps on iPhone XR (needs iOS 27). The automation setup is manual, once.

## History

| Date | Change | Cycle |
|---|---|---|
| 2026-12-26 | Planned | 0 |
| 2026-12-27 | Planned: on/off per source (Calls, Messages, Mail, Other) and quiet hours (D-081) | 7 |
| 2026-12-27 | Built: switches Messages/Mail/Other + quiet hours (calls still ring), `band/alert-filter.ts` (D-092 to D-094) | 7 |
