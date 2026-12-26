# Research 03: Reference projects and licences

Researched 2026-12-26. Commit dates weren't visible; activity is from the repos' own dated docs.

| Project | Platform | Licence | Verified on a real band | Useful for |
|---|---|---|---|---|
| [yuriyurin/Fit3-App](https://github.com/yuriyurin/Fit3-App) | Android (Kotlin) | GPL-3.0-only | Only the firmware flasher is stated as confirmed | Health codec (`Fit3HealthCodec`), settings, weather, music. Its unit tests contain real captured bytes |
| [GokulArumugam/Fit3Bridge](https://github.com/GokulArumugam/Fit3Bridge) | iPhone (Swift) + web test page | GPL-3.0 | Connect, setup, notifications, call ringing, battery, time, background reconnect (iPhone 17, iOS 27, 2026-10-17) | Our closest model: CoreBluetooth code, iOS limits, install steps |
| [firuva/FitBridge](https://github.com/firuva/FitBridge) | Android (Kotlin) | **Proprietary, all rights reserved** | Steps, heart rate, stress, SpO2, sleep, settings, notifications (firmware R390XXU0AZA3) | Best health-data protocol notes |
| [allanarthur/smartwatch_fit3](https://github.com/allanarthur/smartwatch_fit3) | iPhone (Swift) + Python CLI | GPL-3.0 | Not tested on a real band; 44 unit tests pass | Python tools to test the band from Windows |
| [sherutkarsh69/galaxy-fit3-companion](https://github.com/sherutkarsh69/galaxy-fit3-companion) | iPhone (Swift) + Python | None stated | Standard heart-rate service only | Shows the band exposes the standard Heart Rate Service (0x180D) |
| [Gadgetbridge #5035](https://codeberg.org/Freeyourgadget/Gadgetbridge/issues/5035) | Android | Gadgetbridge is AGPL | Testers: most features work, sleep numbers off | Cross-check for health numbers |

## Licence decision

- The owner said copying is fine because the app is **personal and never released** (decision D-007).
- GPL code: fine for private use. If the app were ever shared, it would have to be GPL too.
- FitBridge says no use or copying without written permission. The owner accepts that risk for personal use. **Recommendation:** take the health protocol from Fit3-App (GPL) first, and use FitBridge's docs to check our understanding.
- Samsung's official plugin was decompiled by Fit3Bridge's author to find the call service. We don't redistribute any Samsung files.

## Plan for using them

1. Port the framing, setup, battery, notifications and calls from Fit3Bridge (Swift) and Fit3-App (Kotlin) into our TypeScript codec and Swift module.
2. Port the health codec from Fit3-App. Check field meanings against FitBridge's PROTOCOL.md.
3. Copy their captured byte vectors into our unit tests.
4. Credit each source in a comment at the top of each ported file.
