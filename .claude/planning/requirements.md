# Requirements: version 1

Owner-approved scope, 2026-12-26. "Unproven" = documented by others but not yet seen working on iPhone.

## Devices

- iPhone XR, iOS 18.7.12: connects to the band, main app.
- iPad: reads saved history from the backend. It doesn't connect to the band (the band talks to one phone at a time).

## Always included

| ID | Requirement | Confidence |
|---|---|---|
| R-01 | Pair with the Galaxy Fit3 after a band reset, and reconnect automatically | Proven on iPhone (Fit3Bridge) |
| R-02 | Sync time, time zone and language on every connect | Proven |
| R-03 | Show band battery and connection status | Proven |
| R-04 | A protocol log screen to copy for bug reports | Our own |

## Health dashboard

| ID | Requirement | Confidence |
|---|---|---|
| R-10 | Steps, distance, calories, floors per day and week | Unproven on iPhone |
| R-11 | Heart rate over the day, resting and max, zones | Unproven on iPhone; live heart rate via standard service 0x180D seen working |
| R-12 | Sleep duration, stages (awake, REM, light, deep) and score | Unproven; Gadgetbridge testers report wrong totals |
| R-13 | SpO2 and stress | Unproven on iPhone |
| R-14 | Workouts recorded on the band | Not documented yet; research needed |
| R-15 | "Every metric the band records" (owner's wish): we add each metric once we can decode it, and list what's missing | Ongoing |

## Notifications and calls

| ID | Requirement | Confidence |
|---|---|---|
| R-20 | Messages (SMS/iMessage) to the band through a Shortcuts "Message" automation | Implemented by others, not verified |
| R-21 | Mail to the band through a Shortcuts "Email" automation | Planned by others |
| R-22 | Band rings on incoming calls; missed-call alert | Proven on iPhone while the app runs |
| R-23 | Test buzz button | Easy |
| — | WhatsApp and other apps | **Not possible on iPhone XR.** Needs iOS 27, which XR can't install |
| — | Caller name, reject or silence a call | Not possible on iPhone |

## Band settings

| ID | Requirement | Confidence |
|---|---|---|
| R-30 | Brightness, always-on display, raise to wake, screen timeout | Proven on Android (FitBridge) |
| R-31 | Heart-rate monitoring frequency and high-heart-rate alert | Needs research |
| R-32 | Daily step goal | Needs research |
| R-33 | Find my band (vibrate) | Proven in Gadgetbridge |
| R-34 | Switch between watch faces already on the band | Proven (Fit3Bridge) |
| — | Install new watch faces, update firmware | Not possible on iPhone (needs Bluetooth Classic) |

## Data

| ID | Requirement |
|---|---|
| R-40 | Save all health data on the phone first, so the app works offline |
| R-41 | Sync to our backend and MongoDB (new cluster) when online |
| R-42 | iPad shows the same history |
| R-43 | No third-party analytics. Health data goes only to our own database |

## Design

| ID | Requirement |
|---|---|
| R-50 | Follow the approved design Midnight Pop (`design/e-midnight-pop.html`, skill `midnight-pop`) |
| R-51 | Animated (rings, charts, counters, springs) and smooth; all motion off with Reduce Motion |
| R-52 | Dark and light themes following the iPhone setting; 44 pt touch targets; text at least 13 pt |
