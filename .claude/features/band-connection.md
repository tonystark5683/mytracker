# Feature: Band connection

Status: Planned
Requirements: R-01, R-02, R-03, R-04
Screens: [pairing](../screens/pairing.md), [today](../screens/today.md), [band](../screens/band.md)

## What it does

Finds the Galaxy Fit3, pairs after a band reset, runs the setup handshake, syncs time and language, reads battery, and reconnects by itself in the background.

## How it works (plan)

- Swift Expo module scans for service `0x1A1A`, connects, subscribes to notify `797ae4e9-…`, writes to `63e30bad-…`.
- Handshake: answer the band's 105-byte capability request (byte 1 `0x14` → `0x15`).
- Setup on every connect: service 1 WatchInfo, device status, init settings (time), user agreement.
- Battery: service 11 request `02`.
- Background: CoreBluetooth state restoration; reuse stored MTU if the band doesn't resend the handshake.

Protocol details: [research/02](../research/02-fit3-ble-protocol.md).

## Files

None yet. List every file here when it's created.

| File | Role |
|---|---|

## Tests

Unit tests:
- Frame encode/decode against vector `000dc5c10040010101040200000005000e60ea`
- Time-sync vector `830139000200030a313730303030303030300400302a0501`
- Battery reply `42 05 3a 06 00` = 58%

Device checks (iPhone XR with the band):
- Pair from a freshly reset band
- Reconnects after walking out of range and back
- Reconnects after the iPhone restarts
- Time on band matches iPhone

## Regression checklist

Filled in when built.

## Limits and known issues

A force-quit app won't reconnect until opened. iOS may show a pairing prompt.

## History

| Date | Change | Cycle |
|---|---|---|
| 2026-12-26 | Planned | 0 |
