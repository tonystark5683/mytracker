# Roadmap

Each cycle ends with something working on the real iPhone and band, and the owner says yes before the next one starts. The riskiest things come first.

| Cycle | Goal | Done when | Status |
|---|---|---|---|
| 0 | Research, planning, docs, design preview | Docs in `.claude/`, design approved | **In progress** (waiting for design approval) |
| 1 | **Prove it works.** Scaffold Expo, build the IPA on GitHub Actions, install with Sideloadly, connect to the band from a Swift module: handshake, battery, time, one health request | We see battery %, set the time, and know whether health data comes through on iPhone | Not started |
| 2 | Protocol core in TypeScript with unit tests (framing, encoding, setup, battery); pairing screen; protocol log | Tests pass on captured vectors; pairing screen works on the phone | Not started |
| 3 | Health sync and storage on the phone; Today, Heart, Sleep, Steps screens with animations | Numbers match the band's own screen within agreed tolerance | Not started |
| 4 | Notifications through Shortcuts, call ringing, test buzz; Alerts screen | Message and call alerts reach the band with the app in the background | Not started |
| 5 | Band settings screen | Each setting changes on the band and reads back correctly | Not started |
| 6 | Backend and MongoDB sync; iPad view | History visible on the iPad; works offline then syncs | Not started |
| 7 | Polish: animation pass, design review, background reliability, battery use | Owner signs off on version 1 | Not started |

If Cycle 1 shows health data can't be read on iPhone, we stop and decide with the owner before building screens that depend on it.
