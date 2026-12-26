# Research 01: Can a Galaxy Fit3 work with an iPhone?

Researched 2026-12-26.

## Conclusion

Not officially. Samsung lists the Fit3 as **not compatible with iOS**, and its Galaxy Wearable app is Android-only. Samsung's "Galaxy Fit" App Store app only supports bands up to the Fit2. Third parties have reverse-engineered the band's Bluetooth protocol, so an iPhone app is possible. The owner chose to build their own free app.

## Options found

| Option | Cost | How it's installed | Status | Why not chosen |
|---|---|---|---|---|
| Fit3 Bridge (App Store, id6822542175) | US$5.99 one-time, 3-day trial | App Store | Rated 4.7 from 24 reviews. Claims health sync, notifications via Shortcuts, settings | Owner doesn't want to pay |
| GokulArumugam/Fit3Bridge (GitHub) | Free, GPL-3.0 | Sideload, re-sign every 7 days | Connection, notifications, calls verified on a real band. No health data yet | Fewer features; used as a reference |
| Dalenson/Fit3Bridge | Free fork of the above | AltStore on Windows | Same as above | Same |
| allanarthur/smartwatch_fit3 ("Fit3 Link") | Free, GPL-3.0 | Sideload | Author has not tested on a real band | Unproven; used as a reference |
| sherutkarsh69/galaxy-fit3-companion | Free, no licence stated | Sideload | Only standard heart-rate profile verified | Unproven |
| Galaxios | Free | Sideload | Galaxy Watch (Wear OS 4+) only, not the Fit3 | Wrong device |
| **Build our own (chosen)** | Free | Sideload | Planned | — |

The App Store Fit3 Bridge says it is not related to the GitHub projects with similar names.

## Sources

- [Samsung: watch and phone compatibility](https://www.samsung.com/nz/support/mobile-devices/watch-and-phone-compatibility)
- [Samsung: pairing your Galaxy Fit3](https://www.samsung.com/ae/support/mobile-devices/pairing-your-galaxy-fit3-with-your-phone/)
- [App Store: Samsung Galaxy Fit (Gear Fit)](https://apps.apple.com/app/id1117312500)
- [App Store: Fit3 Bridge](https://apps.apple.com/us/app/fit3-bridge/id6822542175)
- [fit3bridge.com](https://fit3bridge.com/en/)
- [GitHub: GokulArumugam/Fit3Bridge](https://github.com/GokulArumugam/Fit3Bridge)
- [GitHub: Dalenson/Fit3Bridge](https://github.com/Dalenson/Fit3Bridge)
- [GitHub: allanarthur/smartwatch_fit3](https://github.com/allanarthur/smartwatch_fit3)
- [GitHub: sherutkarsh69/galaxy-fit3-companion](https://github.com/sherutkarsh69/galaxy-fit3-companion)
- [Sammy Fans: Galaxios](https://www.sammyfans.com/2026/12/11/samsung-galaxy-watch-now-works-with-iphones-but-theres-a-catch/)
- [Apple Community: Fit3 not compatible with iOS](https://discussions.apple.com/thread/255951919)
