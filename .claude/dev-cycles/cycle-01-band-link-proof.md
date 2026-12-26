# Cycle 01: Prove the iPhone can talk to the band

Dates: planned from 2026-12-26
Branch: `feature/band-link-proof`
Status: **Done 2026-12-26** (approved D-024; re-test passed on the iPhone with the combined build)

## Goal

Install our own MyTracker build on the iPhone XR and, from it, connect to the Galaxy Fit3, read its battery, set its time, and find out whether health data (steps first) can be read on iPhone.

## Why this first

Everything else depends on it, and health data over Bluetooth has never been shown working on an iPhone (research/02). If it fails, we learn that now, before building screens on top of it.

## Done when

- [x] GitHub Actions builds an unsigned MyTracker IPA from `main` (or this branch) with no manual steps.
- [x] The owner installs it with Sideloadly; it opens, and Clerk sign-in still works in this build.
- [x] The app finds the band, connects, and completes the handshake.
- [x] Battery % on screen matches the band. Time on the band matches the iPhone after "Set time".
- [x] A steps request returns data and the number matches the band's own screen, **or** we have a protocol log proving why not, and the owner decides what to do next.
- [x] Protocol framing and messages have unit tests that pass on captured byte vectors.
- [x] Docs updated: feature `band-connection`, this file, progress, decisions, bug log.

Out of scope (later cycles): real Today/Heart/Sleep screens, notifications, calls, settings, backend, background syncing.

## Plan

| # | Task | Who | Output | Check |
|---|---|---|---|---|
| 0 | **PC test (optional, recommended):** small Python script using `bleak` (this PC has Python 3.11) that connects to the band from Windows, does the handshake, reads battery and asks for steps | Claude writes, owner runs with the band nearby | `tools/fit3-pc/` | Prints battery and steps, or a clear error. Answers the health question before any iPhone build |
| 1 | **Protocol core in TypeScript** (no React): SAP framing with CRC-16/ARC, fragment reassembly, handshake reply, setup (WatchInfo, time sync), battery, health request/ack for steps | Claude | `mobile/src/band/protocol/*` | Jest unit tests with the vectors from research/02 (`000dc5c1…60ea`, time sync `830139…0501`, battery `42 05 3a 06 00` = 58%) |
| 2 | **Swift Bluetooth module** (local Expo module): scan for service `0x1A1A`, connect, subscribe to notify `797ae4e9…`, write to `63e30bad…`, report MTU and connection state, pass raw bytes to JavaScript | Claude | `mobile/modules/fit3-ble/` | Compiles in the GitHub build; works on device in task 5 |
| 3 | **App config for a native build:** bundle ID, Bluetooth permission text, `bluetooth-central` background mode, `expo-dev-client`, Clerk config plugin if needed | Claude | `mobile/app.json`, `package.json` | `npx expo prebuild` runs clean in CI |
| 4 | **GitHub Actions workflow** on a macOS runner (Xcode 26.4+): install, `expo prebuild`, `xcodebuild` with signing off, package `MyTracker.ipa`, upload as an artifact. Runs on demand | Claude | `.github/workflows/ios-unsigned.yml` | Green run; IPA attached |
| 5 | **"Band lab" debug screen** (Midnight Pop, calm cards): Scan, Connect, handshake status, battery, Set time, Get steps, live protocol log with Copy | Claude | `mobile/src/app/(home)/band-lab.tsx` | Used on device by owner |
| 6 | **Install and test on the iPhone** | Owner, with Claude's step-by-step guide | Results written in this file | Every "Done when" box ticked or explained |
| 7 | **Wrap up:** `/code-review`, `/security-review`, docs, commit, push when the owner says | Claude | — | Review findings fixed or noted |

Order: 0 and 1 first (no iPhone build needed), then 2–5, then 6.

## Design decisions to confirm (see questions to owner)

1. **Where the protocol lives.** Recommended: the Swift module only moves bytes; all protocol logic is TypeScript, tested on Windows with Jest. Alternative: everything in Swift like Fit3Bridge, which is better for background work but can't be tested on this PC. Background syncing can move pieces to Swift later if needed.
2. **PC test first (task 0).** Recommended if this PC has Bluetooth. It answers the health-data question in an hour, before the build and sideloading work.
3. **Bundle ID:** `com.tonystark5683.mytracker`.
4. **Development build** (`expo-dev-client`): install once, then JavaScript changes load over Wi-Fi like Expo Go. Reinstall only when Swift code changes.

## What the owner needs to do

- **Before task 0:** say whether this PC has Bluetooth. Then, at test time: sync anything you want to keep to the old Android phone, **reset the band** (band Settings → General → Reset), keep it within a metre of the PC.
- **Before task 6, one-time setup on the PC:** install Apple's **iTunes** and **iCloud** for Windows from apple.com (not the Microsoft Store), and **Sideloadly**. Have an Apple ID ready (a spare one is safer, because its password goes into Sideloadly).
- **On the iPhone:** turn on **Settings → Privacy & Security → Developer Mode** when iOS offers it after the first install, then trust the developer in **Settings → General → VPN & Device Management**.
- **Clerk:** the Clerk dashboard may need **Native applications → Native API** turned on for the installed app. Claude will check during task 3 and tell you if a click is needed.

## Risks

| Risk | Plan |
|---|---|
| Health data can't be read on iPhone | Task 0/5 log everything; stop and decide with owner before Cycle 3 |
| Band won't pair or iOS shows no pairing prompt | Reset band again; check Fit3Bridge's steps; log and report |
| GitHub build fails (Xcode, pods, Clerk native pieces) | Iterate on the workflow; at most ~5 attempts on one error, then ask |
| Free Apple ID: app stops after 7 days, 3-app limit | Re-sign with Sideloadly (it can auto-refresh over Wi-Fi) |
| `bluetooth-central` background mode refused by free signing | Not needed for this cycle (foreground only); test it anyway and note the result |
| JavaScript is paused when the app is in the background | Fine for this cycle; revisit in the background-sync cycle |
| Reset erases data on the band | Owner syncs to Android first if wanted |

## Log

- 2026-12-26: Task 6 passed on the iPhone XR: connect, handshake, time, battery, steps 120 = 120. Next: task 7 (review, docs, commit/push when the owner says).
- 2026-12-26: Plan written. Confirmed: Expo SDK 58 supports iOS 16.4+ and needs Xcode 26.4+; unsigned-IPA + Sideloadly pipeline is a known pattern; free Apple ID = 7 days, 3 apps. Unconfirmed: `bluetooth-central` with a free Personal Team (Fit3Bridge reports background reconnect working with a free team).

## Test results

### Task 0: PC test (Windows, Intel Bluetooth, bleak 3.1.0), 2026-12-26

- Offline self-test: 11/11 pass (captured vectors for WatchInfo frame and time sync, battery, fragmentation at MTU 500 and 200, GM/wearable capability, REQUEST_DATA, pedometer parse, large-data chunks). It caught one bug in our port (single-frame attempt must fall back to fragments), fixed.
- Run 1: band found ("Galaxy Fit3 (F7B1)", RSSI −50), connected, ATT MTU 512, then **"Insufficient Authentication"** on subscribe: the band requires bonding.
- Run 2 (`--pair` from bleak): Windows pairing failed; band dropped the link.
- Owner paired the band in Windows Settings → Bluetooth.
- Run 3: **handshake ✅, firmware R390XXU0AZA3 ✅, time sync + setup complete ✅, battery 95% ✅, health capability exchange ✅ (health protocol 301), band sent SYNC_DATA ✅ (types 149, 134, 5; one 7,819-byte large payload in 9 chunks), our REQUEST_DATA accepted ✅.** No type-7 step records yet: band freshly reset (0 steps).
- Log: `captures/fit3-pc-20261226-172619.log` (gitignored, personal data).
- Owner confirmed on the band: battery 95% ✅, time correct ✅.
- Run 4 (after walking 100+ steps): **step records received ✅**: type 7 interval records 17:28 → 46 steps, 17:29 → 64 steps = **110 steps**. Battery 94%. The band sent the same records twice: count each start minute once (fixed in the script summary; the app codec must do the same). Log: `captures/fit3-pc-20261226-172959.log`.
- **Conclusion: health data (steps) can be read from the band without Samsung software.** Task 0 done.
- Owner confirmed the band showed **110 steps**, matching the decoded records.

### Task 1: protocol core in TypeScript, 2026-12-26

- `mobile/src/band/protocol/` (bytes, sap, messages, health, session). Jest added (`jest-expo` preset, `npm test`); tsconfig lists `jest` types (TypeScript 6 no longer loads them automatically).
- **41 tests pass**: published vectors (WatchInfo frame, time sync, battery), real bytes the owner's band accepted (GM and 759-byte wearable capability responses, REQUEST_DATA, acks), fragmentation at MTU 500/200/120, reassembly order, CRC check value, large-data chunks, step parsing and the resend-dedupe rule, and a full `BandSession` conversation with a fake band.
- Real step logs are not committed (personal data); step tests use synthetic records in the real layout.
- `npx tsc --noEmit` and `npx expo lint` pass.
- Committed `b831263`.

### Task 2: Swift Bluetooth module, 2026-12-26

- `mobile/modules/fit3-ble/` (local Expo module, iOS only): `expo-module.config.json`, `ios/Fit3Ble.podspec` (iOS 16.4, CoreBluetooth), `ios/Fit3BleModule.swift`, `index.ts`.
- Swift = transport only: scan (by name "Fit3" or service 0x1A1A; also lists already-connected bands), connect, discover service/characteristics, enable notifications (iOS pairing prompt appears here), ordered writes (with response when supported), events `onBluetooth`, `onDevice`, `onConnection` (`connecting|connected|ready|disconnected|failed|write-error`), `onData` (hex). No background restoration yet.
- JS uses `requireOptionalNativeModule`, so the module is `null` in Expo Go and the app still runs there.
- `create-expo-module` hung on Windows; files written from Expo's 58.0.9 template (D-028).
- Swift can't be compiled on Windows: **first compile happens in the GitHub build (task 4)**.

### Task 3: native build config, 2026-12-26

- `app.json`: `ios.bundleIdentifier` `com.tonystark5683.mytracker`, `supportsTablet`, `NSBluetoothAlwaysUsageDescription`, `UIBackgroundModes: [bluetooth-central]`, `ITSAppUsesNonExemptEncryption: false`; plugins `expo-secure-store`, `["@clerk/expo", {"appleSignIn": false}]` (D-029). `expo-dev-client` installed.
- `expo prebuild` refuses iOS on Windows; `npx expo config --type introspect` confirmed: bundle ID, Bluetooth text, background mode, URL schemes `mytracker` + `exp+mytracker`, **no entitlements**.

### Task 4: GitHub Actions build, 2026-12-26

- `.github/workflows/ios-unsigned.yml`: `macos-26` runner, newest Xcode, Node 22, `npm ci`, **unit tests**, `expo prebuild --platform ios --clean`, unsigned Debug `xcodebuild` for device, zip `Payload/` → artifact **`MyTracker-dev-ipa`** (14 days). On failure uploads `xcodebuild-log`. Runs on push to `main`/`feature/**` touching `mobile/**`, or manually.
- Local checks before push: 41 tests, tsc, lint, YAML parse all pass.
- **First GitHub run 51947808196: success on the first try** (Xcode 26.6 build 17F113 on `macos-26`; unit tests pass on macOS; prebuild + CocoaPods OK; `** BUILD SUCCEEDED **`; 0 warnings from Fit3Ble). Artifact `MyTracker-dev-ipa` = `MyTracker-dev.ipa`, 31 MB, downloaded with `gh` to `C:\Users\Procastinator\Desktop\MyTracker-build\`.
- GitHub CLI 2.108.0 installed (winget) and signed in as the owner (token in Windows Credential Manager). New VS Code terminals need a restart to find `gh` on PATH; meanwhile use `"C:\Program Files\GitHub CLI\gh.exe"`.

### Task 5: Band lab screen, 2026-12-26

- `src/band/band-link.ts` (`useBandLink`), `src/app/(home)/band-lab.tsx` (tab "Band", replaced the starter's Explore), `screens/band-lab.md`, owner guide `guides/install-on-iphone.md`. tsc, lint and iOS JS bundle pass. JS only: no new native build needed.

### Task 6: first test on the iPhone XR (iOS 18.7.12), 2026-12-26

Setup: band removed from Windows Bluetooth and reset; Clerk Native API confirmed on (Frontend API `/v1/environment?_is_native=true` answers normally; the Clerk MCP needed a re-login, so checked this way). Sideloadly 0.80 installed `MyTracker-dev.ipa` with the owner's Apple ID (100%). Developer Mode on, developer trusted. Dev server `npx expo start --dev-client --lan`; launcher connected with `http://192.168.1.4:8081`; iOS bundle 6.3 s, 1891 modules. Signed in with Clerk in the dev build.

Problems hit (both setup, no code change): BUG-003 launcher "SSL error" (URL typed without `http://`), BUG-002 `Peer removed pairing information` (iPhone kept an old pairing; fixed with Forget This Device, then the pairing popup appeared).

Results, all owner-confirmed:

| Check | Result |
|---|---|
| Connect + pair | ✅ connected 0.6 s after `connecting`, `ready` (notifications on) 7 s later; max write 512 B |
| Handshake | ✅ transport MTU 500 (PC got less) |
| Firmware | ✅ R390XXU0AZA3 (same as PC) |
| Setup + time | ✅ band accepted InitSettings; owner: band clock matches the iPhone |
| Battery | ✅ matches the band (owner) |
| Health channel | ✅ protocol 301; data types 5, 134, 149 (7819 B large transfer, 9 chunks, acked) at connect |
| Steps | ✅ after a walk: each "Get steps" returned type 7 (91 → 149 → 207 B as minutes were added); **app 120 = band 120** |

Notes: at connect, right after a reset, there was no type 7 yet (no finished step minutes). The band sends `media 010102` every few seconds (probably asking for media playback state); ignored for now, look at it in the media/notifications cycle. The raw log has the band's serial number and an account-style id, so it is not committed.

### Task 7: review and fixes, 2026-12-26

- `/code-review` (medium): 6 findings, all confirmed and fixed (BUG-004). `/security-review`: no high-confidence vulnerabilities; no secrets or band address/step data in test vectors; workflow has read-only permissions and no untrusted inputs. Low-severity note kept by the owner's choice (D-034): band name "(F7B1)" and the step-test details in docs.
- After fixes: tsc, lint, **42 Jest tests** pass (new: "Get steps before the health channel is ready"). Swift is checked by the next GitHub build.
- **iPhone re-test after the new build (owner):**
  - [x] Install the new IPA with Sideloadly; open; dev server connects; sign in.
  - [x] Connect → ready → battery, Set time, Get steps still match the band.
  - [x] Turn Bluetooth off in Settings while connected → Band lab shows "Disconnected (Bluetooth is poweredOff)". Turn it on → scan → connect again.
  - [x] Disconnect, then connect again → works without re-pairing.

- **Re-test passed 2026-12-26** (combined build, run 51963966325 on `macos-26-intel`, Sideloadly reinstall): connect → ready in 0.2 s without a pairing popup; time set; battery reply; steps match the band (owner); Bluetooth off in Settings → `disconnected (Bluetooth is poweredOff)`; Bluetooth on → reconnect and full setup in ~1 s; every health batch saved, then acked (Cycle 2 store), no "save failed". First heart-rate data (type 10, 677 B) arrived and its first record decodes with the Fit3-App layout (41-byte record, 86 bpm).
- Seen: after a reconnect the band resends all of today's records (our REQUEST_DATA asks for a full exchange, params 4/5 = 0); the store's keys make that harmless. Follow-up: send a last-sync cursor.

## Docs updated

- [ ] Feature docs
- [ ] Screen docs
- [ ] progress.md
- [ ] decisions.md
- [ ] bug-log.md

## Sources

- [vexo: Expo SDK 58 upgrade guide](https://www.vexo.co/blogs/expo-sdk-58-upgrade-guide), [reactnative.help: Expo SDK 58](https://www.reactnative.help/expo-sdk-58)
- [ipa-builder](https://github.com/adro0303/ipa-builder), [RepUno](https://github.com/iUnrealCoding/RepUno), [IPA Factory](https://github.com/Bobbykelvin11/ipa-factory)
- [Apple: supported capabilities (iOS)](https://developer.apple.com/help/account/reference/supported-capabilities-ios/), [Apple forums: personal device installs](https://origin-devforums.apple.com/forums/thread/823137)
