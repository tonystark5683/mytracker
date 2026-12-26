# Cycle 05: Notifications, call alerts and background sync

Dates: planned from 2026-12-27
Branch: `feature/alerts-sync` (from `feature/reliability`; one cycle, built feature by feature, one review, one merge)
Status: **Done 2026-12-27, merging with Cycle 4 (D-070)**: test buzz, Messages and Mail verified; call test on hold (D-069); dev build for the BUG-007 Swift fixes after the merge; approved 2026-12-27 (D-062 one cycle; D-063 Shortcuts Messages + Mail, config-plugin fallback; D-064 calls + keep-alive switch off by default; D-065 sync every 30 min)

## Goal

The band buzzes for messages, mail and incoming calls from the iPhone, and Today stays up to date without opening the app.

## What iOS allows (research 2026-12-27, Fit3Bridge GPL-3.0)

- No app can read other apps' notifications, and the Fit3 has no ANCS. Forwarding works only through **Shortcuts automations** that call our action "Send to band" (Messages and Mail triggers). WhatsApp/Instagram etc. can't be forwarded on iPhone.
- Calls: `CXCallObserver` says a call is ringing / answered / ended, **not who's calling**, and only while the app runs. Fit3Bridge keeps the app running with a silent audio loop ("KeepAlive", `audio` background mode, costs battery, off by default).
- Protocol (Fit3Bridge `NotificationCodec.swift` = port of Fit3-App, GPL-3.0; `CallCodec.swift` from Samsung's plugin, no licence line):
  - Notifications, service 7: capability `0d`; new `80|85 <n> 00 01 01<seq LE32> 06<len><appId> 02<ms LE64> 03<len><title ≤60 B> 04<len LE16><body ≤100 B> 0e<len><appName> 0f 01 10 00 [0c<len><category>] 12<len><package>`; band ack `40 01 <seq LE32> 0b 01`; delete `01 01 <seq>`, clear `08`.
  - Calls, service 3: enable `08 01`; contact `82 07 00 01 07<1 LE32> 05<len><agent> 06<ms LE64> 04<len><name> 03<len><number> 09 00`; state `03 01` ringing, `03 02` answered, `03 00` ended; missed `86 03 04<name> 03<number> 06<ms LE64>`.

## Plan (approved by owner on 2026-12-27)

| # | Task | Native? | Test |
|---|---|---|---|
| 1 | Background sync: while connected in the background, ask for new data when the band wakes the app and the last sync is older than 30 min (D-065) | no | unit test of the timing rule; counter |
| 2 | Notification + call encoders in TypeScript, with byte tests | no | Jest |
| 3 | Session: notification capability, send queue (wait for ready, keep 2 min), acks; call ring/answer/end/missed | no | Jest with the fake band |
| 4 | Swift: "Send to band" App Intent for Shortcuts → event to JS → band; fallback: add it to the app target with a config plugin (D-063) | yes | on the iPhone: Shortcuts automation |
| 5 | Swift: call observer (`CXCallObserver`) → JS → band; keep-alive audio behind a Settings switch, off by default (D-064) | yes | on the iPhone: call from another phone |
| 6 | CoreBluetooth state restoration (iOS relaunches the app for the band after a kill) | yes | iPhone |
| 7 | Settings: Alerts section (test buzz, calls on/off, keep-alive on/off, how to set up the Shortcuts automations) | no | iPhone |
| 8 | One native build (dev + release), reviews, docs, learning.html; owner merges | | |

## Risks

- App Intents defined in an Expo module (a CocoaPod) may not be found by Shortcuts; then we add the intent to the app target with a config plugin, or fall back to an "Open URL" shortcut that briefly opens the app.
- An intent that runs while the app is suspended must reach a running JavaScript engine and a connected band: unverified (Fit3Bridge: "verify it runs in the background" is still open).
- Keep-alive audio costs battery (unmeasured anywhere) and wouldn't pass App Store review (fine for a sideloaded personal app).
- Call agent bytes come from Samsung's decompiled plugin (via Fit3Bridge); personal use only (golden rule 9).

## Log

- 2026-12-27: Plan approved (D-062..D-065). Tasks 2–3: `alerts.ts` encoders/parsers + session queue, acks, calls (100 tests). Task 1: background sync rule `shouldBackgroundSync` (30 min, tested) wired into the band link. Task 7: Alerts card (test buzz, call alerts, keep-alive switch, Shortcuts steps).
- 2026-12-27: Native (tasks 4–6): `Fit3Alerts.swift` (CallKit observer → `onCall`; silent-audio keep-alive), module functions `setCallAlerts`, `setKeepAlive`, `takeShortcuts`, event `onShortcut`, CoreBluetooth restore identifier + `willRestoreState` (drops the restored link so auto-reconnect gets a fresh handshake). App Intent `SendToBandIntent.swift` added to the **app target** by `plugins/with-send-to-band-intent.js` (D-063 fallback used directly, because Shortcuts doesn't find intents in a static pod); `audio` background mode. JS: calls and shortcuts go to the band; switches applied at start. 101 tests, tsc, lint, iOS bundle pass. Swift is checked by the GitHub build.
- 2026-12-27: Builds: 6 ran at once (every push started one) → builds only on request (D-066). The ccache step hung on the Intel runner (Homebrew) → removed (D-067, D-068); a frozen run needed force-cancel. Dev build run 51992966546 **succeeded** (compile 43 min, no Fit3 warnings). IPA checked: `Metadata.appintents/extract.actionsdata` contains `SendToBandIntent` / "Send to band"; UIBackgroundModes bluetooth-central + audio. Waiting for the owner's iPhone test.
- 2026-12-27: **iPhone checks (owner):** Settings → Send a test buzz: band buzzed ✅. Shortcuts Message automation with "Send to band": message arrived on the band ✅ (first try: owner couldn't find Automation; step-by-step iOS 18 path given). Call alert: not tested yet.
- 2026-12-27: Mail automation → band ✅ (owner). Call-alert test on hold until tomorrow (D-069). Next: reviews, docs, merge of Cycles 4 + 5.
- 2026-12-27: `/code-review`: 8 findings (BUG-007), fixed. `/security-review`: no vulnerabilities (only the owner's Shortcuts/Siri can run the action; no URL scheme or other entry point; length fields safe). Privacy fix from its notes: notification frames in the protocol log show only header + length ("text hidden"), test added; 103 tests. Notes kept: message text waits in UserDefaults until JS reads it (app sandbox); GPL/Samsung-plugin licensing (personal use only).
- 2026-12-27: Owner: merge Cycles 4 + 5 now, dev build after (D-070).
