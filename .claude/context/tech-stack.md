# Tech stack

Status: **proposed, owner-approved in principle on 2026-12-26**. Exact versions are fixed when the app is scaffolded (Cycle 1).

## iPhone and iPad app

| Part | Choice | Why |
|---|---|---|
| Framework | Expo SDK 58 + React Native 0.88 + TypeScript (Node 22.13+) | Created 2026-12-26 by `clerk init` (D-022). Same family as Labour-app |
| Navigation | Expo Router | Same as Labour-app |
| Animation | react-native-reanimated + react-native-gesture-handler | Smooth, runs on the UI thread |
| Charts | react-native-svg with our own chart components | Full control over the approved design |
| Haptics | expo-haptics | Light taps on toggles |
| Band Bluetooth | **Custom Swift Expo module** using CoreBluetooth | Background reconnect and state restoration need native control (decision D-003) |
| Fallback | react-native-ble-plx | If the Swift module blocks us, test this in Cycle 1 |
| Phone storage | expo-sqlite | Saves data offline, then syncs |
| Secrets on phone | expo-secure-store | Holds the backend key |
| Dev builds | expo-dev-client | JS changes load over Wi-Fi without reinstalling |

## Backend

| Part | Choice | Note |
|---|---|---|
| Server | Node + Express | Same as Labour-app's Backend |
| Database | MongoDB with Mongoose | **New cluster, new user and password** (decision D-005) |
| Rate limiting | Upstash Redis + `@upstash/ratelimit`, as in Labour-app | Optional; add if the API is public |
| Auth | **Clerk**: `@clerk/clerk-expo` in the app, token verified by the backend | Owner's choice (D-018), same as Labour-app. **New Clerk application**, not Labour-app's |
| Hosting | **Render** (free tier), as in Labour-app | A cron job pings the API every 14 min to keep it awake, as Labour-app does (D-017) |

## Labour-app reference

`C:\Users\Procastinator\Desktop\Projects\Labour-app` uses Expo SDK 53, Expo Router 5, Reanimated 3, Clerk auth, and an Express backend on Render with MongoDB (Mongoose), Upstash rate limiting and a keep-awake cron job. `@neondatabase/serverless` is installed there but not used in its code (checked 2026-12-26). We reuse the patterns. **We do not copy its `.env`**, and we don't read it unless the owner asks.

## Build and install (free Apple ID)

1. GitHub Actions on a macOS runner runs `expo prebuild` and `xcodebuild` without signing, and uploads an unsigned `.ipa`. The repo is public, so these runs are free.
2. Sideloadly on Windows signs the IPA with the owner's Apple ID and installs it over USB.
3. The app expires after 7 days. Sideloadly can re-sign over Wi-Fi while the PC is on.

Step-by-step: [../research/05-install-with-free-apple-id.md](../research/05-install-with-free-apple-id.md).

## Tools on the owner's PC (checked 2026-12-26)

- Windows 11, Node 20.17.0, npm 11.2, Git 2.40, Python 3.11.4.
- GitHub CLI (`gh`): not installed.
