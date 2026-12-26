# Project overview

## Why this exists

The Galaxy Fit3 only pairs through Samsung's Galaxy Wearable app, which is Android-only. The owner moved to an iPhone. The paid iPhone app (Fit3 Bridge, US$5.99) was ruled out, so we are building a free one for personal use.

## Who uses it

- One person: the owner.
- Devices: **iPhone XR on iOS 18.7.12** (the band connects here) and an iPad (views synced data).
- iPhone XR can't update past iOS 18. Apple dropped it in iOS 26.

## How it fits together

```
Galaxy Fit3 ──Bluetooth LE (Samsung SAP protocol)──► iPhone app (Expo + Swift BLE module)
                                                       │  saves first on the phone (offline works)
                                                       ▼
                                          Backend API (Node + Express) ──► MongoDB (new cluster)
                                                       ▲
                                              iPad app reads history
```

- **Band link:** a small Swift module uses CoreBluetooth to talk to the band's GATT service `0x1A1A`. Protocol details: [../research/02-fit3-ble-protocol.md](../research/02-fit3-ble-protocol.md).
- **Protocol logic:** the framing, message encoding and health decoding are in TypeScript, unit-tested against real captured bytes.
- **App UI:** Expo Router screens with Reanimated animations, following the approved design in `design/`.
- **Storage:** data is saved on the phone first, then synced to MongoDB through our backend. The iPad reads from the backend.

## Version 1 scope (owner-approved 2026-12-26)

Connection, time sync and battery are always included. On top of that:

1. Health dashboard: steps, heart rate, sleep, SpO2, stress, calories, workouts.
2. Notifications: messages and mail through iOS Shortcuts automations.
3. Call alerts: the band rings on an incoming call.
4. Band settings: display, wake, heart-rate monitoring, goals, find my band.
5. History saved to MongoDB.

Full list with limits: [../planning/requirements.md](../planning/requirements.md).

## Things iPhone does not allow

- Reading other apps' notifications. This rules out WhatsApp on iPhone XR; the iOS 27 route doesn't reach this phone.
- Caller name on calls. Rejecting or silencing a call from the band.
- Bluetooth Classic (RFCOMM). This rules out installing new watch faces and firmware updates.
- A force-quit app stays stopped. Syncing stops until the app is opened again.
