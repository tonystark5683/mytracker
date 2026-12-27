# Feature: Band settings

Status: **Working on the owner's band (2026-12-27)**: display, vibration, wrist/button, watch faces, goals, find my band. Not included: sleep/theatre mode (D-086), double press (D-091), heart-rate settings (later, D-079)
Requirements: R-30, R-31, R-32, R-33, R-34
Screens: [band](../screens/band.md)

## What it does

Changes the band's settings from the iPhone: brightness, always-on display, raise to wake, timeout, heart-rate monitoring, goals, find my band, and switching between watch faces already on the band.

## How it works (plan)

- Service 11 settings read and write (FitBridge verified on Android).
- Service 6 for watch faces: list, select.
- Read back after each write so the screen shows the band's real state.

Protocol details: [research/02](../research/02-fit3-ble-protocol.md).

## Cycle 7 plan (2026-12-27)

Scope and protocol table: [cycle-07](../dev-cycles/cycle-07-band-settings-polish.md). Display, vibration, modes, wrist/button, double press and full-settings read from Fit3-App `Fit3SettingsCodec.kt` (service 11); watch faces from Fit3Bridge `WatchFaceCodec.swift` (service 6); goals from Fit3-App `Fit3ActivityGoalCodec.kt`. Find my band uses the call ring (D-078). Heart-rate settings later from an Android capture (D-079).

## Files

None yet. List every file here when it's created.

| File | Role |
|---|---|

## Tests

Unit tests:
- Settings encoders and decoders

Device checks (iPhone XR with the band):
- Each setting changes on the band
- Reading back shows the same value
- Watch face switch works

## Regression checklist

Filled in when built.

## Limits and known issues

Can't install new watch faces or update firmware (needs Bluetooth Classic). Heart-rate monitoring and goal messages need research.

## History

| Date | Change | Cycle |
|---|---|---|
| 2026-12-26 | Planned | 0 |
| 2026-12-27 | Scope and sources decided | 7 |
| 2026-12-27 | Built and verified on the band (Settings test 14/14, Band settings page) | 7 |
