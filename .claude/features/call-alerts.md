# Feature: Call alerts

Status: Planned
Requirements: R-22
Screens: [alerts](../screens/alerts.md)

## What it does

Makes the band ring during an incoming call and shows a missed-call alert.

## How it works (plan)

- CallKit `CXCallObserver` sees call state while the app runs; silent audio keeps the app alive (Fit3Bridge method).
- Service 3: enable `08 01`, contact info `82 07 …`, state `03 01` ringing / `03 02` answered / `03 00` ended; missed call `86 03 …` 2 s after an unanswered end.

Protocol details: [research/02](../research/02-fit3-ble-protocol.md).

## Files

None yet. List every file here when it's created.

| File | Role |
|---|---|

## Tests

Unit tests:
- Call message encoders against Fit3Bridge bytes

Device checks (iPhone XR with the band):
- Band rings on incoming call with app in background
- Ringing stops when answered
- Missed call appears when not answered
- Battery drain from keep-alive measured over a day

## Regression checklist

Filled in when built.

## Limits and known issues

No caller name, can't reject or silence from the band. Stops if the app is force-quit.

## History

| Date | Change | Cycle |
|---|---|---|
| 2026-12-26 | Planned | 0 |
