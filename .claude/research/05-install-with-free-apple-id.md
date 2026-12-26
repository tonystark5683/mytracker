# Research 05: Installing our app on iPhone XR with a free Apple ID

Researched 2026-12-26. Not yet tried by us; Cycle 1 tests it.

## What you need

- iPhone XR (iOS 18.7.12) and a USB cable.
- This Windows PC.
- An Apple ID. A spare one is safer, since its password goes into Sideloadly.
- Apple's **iTunes** and **iCloud** for Windows, from apple.com, not the Microsoft Store (per allanarthur's install guide).
- **Sideloadly** for Windows.
- The GitHub repo `tonystark5683/mytracker` (public, so its macOS build minutes are free).

Windows can't build iPhone apps, so a GitHub Actions macOS runner builds an **unsigned .ipa**. Sideloadly signs it on your PC with your Apple ID.

## Steps (first time)

1. GitHub Actions builds the app and attaches `MyTracker.ipa` to the run.
2. Plug in the iPhone and tap **Trust**.
3. Open Sideloadly, choose the IPA, enter the Apple ID, press Start.
4. On the iPhone, turn on **Settings > Privacy & Security > Developer Mode** and restart.
5. Trust the developer: **Settings > General > VPN & Device Management > [your Apple ID] > Trust**.
6. Open MyTracker.

## Limits of a free Apple ID

- The app **expires after 7 days**. Sideloadly can re-sign it automatically over Wi-Fi while the PC is on and on the same network.
- At most **3 sideloaded apps** at a time per free Apple ID.
- Apple Health (HealthKit) access may not work with a free account. Unconfirmed. We don't need it: we keep our own dashboard and MongoDB.
- The iPad needs its own install the same way.

## Day-to-day development

- We install a **development build** (expo-dev-client) once a week.
- Code changes then load over Wi-Fi from `npx expo start` on the PC. No reinstall needed unless native code (the Swift Bluetooth module) changes.

## Alternatives

| Option | Cost | Note |
|---|---|---|
| SideStore | Free | Re-signs on the phone itself after a one-time setup from a PC |
| AltStore Classic | Free | Similar to Sideloadly, used by the Dalenson fork |
| Paid Apple Developer account | US$99/year | No weekly refresh, TestFlight, Apple Health |

## Sources

- [Fit3Bridge README](https://github.com/GokulArumugam/Fit3Bridge) and [STATUS.md](https://github.com/GokulArumugam/Fit3Bridge/blob/main/docs/STATUS.md): 7-day re-signing, Developer Mode
- [allanarthur INSTALACAO.md](https://github.com/allanarthur/smartwatch_fit3/blob/main/docs/INSTALACAO.md): Sideloadly on Windows, 3-app limit, HealthKit doubt
- [Dalenson/Fit3Bridge](https://github.com/Dalenson/Fit3Bridge): AltStore on Windows
- [Expo: Apple Developer Program, free vs paid](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid)
- [Expo: Bluetooth LE apps](https://expo.dev/blog/how-to-build-a-bluetooth-low-energy-powered-expo-app): BLE needs a development build, not Expo Go
- [MacRumors: iPhones that won't get iOS 26](https://www.macrumors.com/2025/09/08/iphones-running-ios-18-that-wont-get-ios-26/): iPhone XR stays on iOS 18
