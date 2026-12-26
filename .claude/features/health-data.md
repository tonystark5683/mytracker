# Feature: Health data sync

Status: Protocol for steps done and tested (Cycle 1); steps read from the owner's band via PC on 2026-12-26
Requirements: R-10, R-11, R-12, R-13, R-14, R-15
Screens: [today](../screens/today.md), [heart-rate](../screens/heart-rate.md), [sleep](../screens/sleep.md), [steps](../screens/steps.md)

## What it does

Reads every health metric the band records (steps, distance, calories, floors, heart rate, sleep and stages, SpO2, stress, workouts), saves it on the phone, and keeps it up to date.

## How it works (plan)

- Answer the band's GM capability request on service 10 first.
- Request and ack data by type: steps 7, heart rate 10, sleep 16/17, stress 19, SpO2 112 (research/02).
- Live heart rate can also come from the standard Heart Rate Service 0x180D.
- Decode into typed records, save with expo-sqlite, mark as unsynced for the backend.

Protocol details: [research/02](../research/02-fit3-ble-protocol.md).

## Files

| File | Role |
|---|---|
| `mobile/src/band/protocol/health.ts` | Capability exchange, REQUEST_DATA, acks, large-data chunks, step intervals (deduped by start minute) |
| `mobile/src/band/protocol/session.ts` | Drives the health exchange after setup |
| `mobile/src/band/protocol/vitals.ts` | Heart rate (10), sleep episodes (16), stress (19), SpO2 (112): length-prefixed TLV records (Cycle 2) |
| `mobile/src/band/protocol/sleep.ts` | Sleep stages (17), merge/dedupe, time asleep per day (Cycle 2) |

## Tests

Unit tests:
- Decoder tests from Fit3-App's captured vectors for each type
- Ack logic: band doesn't resend after a correct ack

Device checks (iPhone XR with the band):
- Steps today match the band's screen
- Last night's sleep total matches the band (Gadgetbridge saw wrong totals)
- SpO2 and stress values look sane

## Regression checklist

Filled in when built.

## Limits and known issues

Steps verified on the real band from a PC (110 steps = band's own count). Heart rate, sleep (+stages), stress and SpO2 decoders ported from Fit3-App with its test cases (Cycle 2 task 1); not yet seen from the owner's band. Data types 149, 134 and 5 arrive too and are not decoded yet. Workout records aren't documented yet.

## History

| Date | Change | Cycle |
|---|---|---|
| 2026-12-26 | Planned | 0 |
