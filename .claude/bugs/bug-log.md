# Bug log

One entry per bug. Newest at the top. Keep fixed bugs: they explain why code looks the way it does.

## Template

```
### BUG-NNN: <short symptom>
- Found: <date>, cycle NN, by <who>
- Status: Open | Fixing | Fixed (<date>) | Won't fix
- Feature: <link to feature doc>
- Steps to reproduce:
- Expected:
- Actual:
- Protocol log / screenshot:
- Cause:
- Fix: <what changed, which files>
- Guarded by: <test name or regression check>
```

## Bugs

### BUG-008: Cycle 6 review: sync could skip, loop, block or lock out (8 findings + 1 minor)
- Found: 2026-12-27, cycle 6, `/code-review` (medium) on `main...feature/backend-ipad`; `/security-review` found no vulnerabilities
- Status: Fixed (2026-12-27)
- Feature: [data-sync](../features/data-sync.md)
- Findings and fixes:
  1. iPad paging could skip rows (one time cursor across four collections; many rows in one millisecond). Fix: opaque cursor per collection with (time, id) of the last row sent.
  2. Rows still being written during an iPad read could be missed. Fix: once caught up, the cursor steps back 60 s (re-downloading a minute is harmless: saves are idempotent).
  3. Sync re-ran on every render (unstable `dataChanged` / `getToken`). Fix: stable callback + ref.
  4. The v5 migration wasn't crash-safe (duplicate column on the next launch). Fix: add each `uploaded` column only if missing.
  5. A row changed during an upload could be marked uploaded with old values on the server. Fix: mark only rows where every sent column still matches.
  6. One invalid record made every upload fail with 400. Fix: the server skips invalid records and reports `skipped`.
  7. One incomplete server record could make every iPad download fail. Fix: the server requires the fields the phone stores as NOT NULL; the app also skips incomplete rows.
  8. Keep-awake ping also needed NODE_ENV=production (undocumented). Fix: starts whenever API_URL is set.
  9. (minor) No rate limit. Fix: 120 data requests per minute per signed-in user (express-rate-limit).
- Security-review note applied: server error logs show only the error name/code/message, never the failed records.
- Guarded by: backend tests (skip invalid, paging with limit 7 over 30 same-ms rows, rate limit, bad/evil cursor) and app tests (crash-safe migration, cursor URL).

### BUG-007: Cycle 5 review: alerts could be lost or stop (8 findings)
- Found: 2026-12-27, cycle 5 task 8, `/code-review` (medium) on `main...feature/alerts-sync`
- Status: Fixed in code (2026-12-27); Swift checked by the next build; calls checked on the iPhone with the call test (on hold, D-069)
- Feature: [notifications](../features/notifications.md), [call-alerts](../features/call-alerts.md)
- Findings and fixes:
  1. A Shortcuts request while the band was disconnected was dropped. Fix: JS keeps it (2 min, 20 items) and sends it when the band is ready.
  2. Call monitor: with alerts off during a ringing call, the end was never seen and every later call was ignored. Fix: always track calls; only the emit depends on the switch; switching resets the state.
  3. The native shortcut queue was changed from two threads. Fix: requests live in UserDefaults; the App Intent and `takeShortcuts` (now an AsyncFunction on the main queue) both use them on the main thread.
  4. The band was always told call alerts were on. Fix: the session sends `08 00`/`08 01` from the Settings switch, at setup and when it changes.
  5. A Shortcuts request that launched the app was lost (module not created yet). Fix: the intent saves to UserDefaults before posting; JS takes them at start.
  6. Call timers piled up. Fix: ids removed when they fire. Kept on purpose (Fit3Bridge): after "answered", the band's call screen is cleared 2 s later.
  7. State restoration needs the Bluetooth manager at launch. Fix: created when the module starts. Kept: a restored link is dropped so a new connection gets the band's handshake.
  8. Launching straight into the background never started counting / background sync. Fix: check `AppState.currentState` at mount.
- Guarded by: session test "call alerts setting"; device checks (disconnected band + message; call with alerts toggled).

### BUG-006: Background counter could lose or misplace its numbers (Cycle 4 review)
- Found: 2026-12-27, cycle 4 task 5, `/code-review` (medium) on `main...feature/reliability`; all three confirmed
- Status: Fixed (2026-12-27)
- Feature: [band-connection](../features/band-connection.md)
- Findings and fixes:
  1. Counts were written only on an hour change or when the app came back, so an app killed overnight lost them. Fix: write every 20 messages, on each new hour, on return, and when the provider unmounts; connected time is checkpointed on each write.
  2. A long connected stretch was written into one hour (could exceed 24 h in 24 h). Fix: connected time is split at clock-hour boundaries.
  3. iOS's short "inactive" state (Control Center, app switcher, incoming call) counted as background. Fix: only the "background" state starts counting.
- Guarded by: `src/health/__tests__/bg-counter.test.ts` (6 tests; logic moved into the pure `BackgroundCounter`).

### BUG-005: Code review of Cycle 2 task 4 + reliability fixes (5 findings)
- Found: 2026-12-26, cycle 2 task 7, `/code-review` (medium) on `main...feature/today-screen`; all five confirmed in the code
- Status: Fixed in code (2026-12-26); device check with the owner
- Feature: [band-connection](../features/band-connection.md), [health-data](../features/health-data.md)
- Findings and fixes:
  1. **Reconnect loop:** the auto-reconnect effect re-ran whenever the link became idle, so a failed connect (refused pairing, missing service) retried at once, forever (battery). Fix: reconnect only when the remembered band loads, Bluetooth turns on, or the app returns to the foreground; never in reaction to a failure.
  2. **Disconnect didn't stick:** the same effect reconnected right after the user tapped Disconnect. Fix: a "user stopped" flag, cleared by Connect or pull-to-refresh.
  3. **Fatal crashes not saved:** the global handler wrote the crash log asynchronously and then let React Native close the app. Fix: fatal errors are written with expo-sqlite's synchronous `runSync` first.
  4. **Pull-to-refresh / Reconnect did nothing while connecting** (and when connected but the health channel wasn't ready). Fix: `sync()` asks for data whenever a session exists (the session re-sends its probe if needed) and otherwise re-issues the connect request.
  5. **Personal info lost on back:** values saved only on end-editing, and the initial load could overwrite typed text. Fix: save on leaving the page if edited; don't apply the loaded value once the user has typed.
- Guarded by: golden rule 10; device checks (Disconnect stays disconnected; decline pairing → no loop; type weight then tap back → kept).

### BUG-004: Code review of Cycle 1 (6 findings)
- Found: 2026-12-26, cycle 1 task 7, `/code-review` (medium) on `main...feature/band-link-proof`; all six checked against the code
- Status: Fixed in code (2026-12-26); Swift parts wait for the GitHub build and an iPhone re-test
- Feature: [band-connection](../features/band-connection.md)
- Findings and fixes:
  1. One failed write (`write-error`) was stored as the connection state, so the Band lab hid every connected control. Fix: `band-link.ts` only shows the message.
  2. Bluetooth turned off while connected: iOS drops the link without `didDisconnectPeripheral`, so the app kept saying connected. Fix: `centralManagerDidUpdateState` resets and emits `disconnected` ("Bluetooth is poweredOff").
  3. Tapping a second band while the first was connecting left the first connection running, and its callbacks could overwrite the new one's characteristics. Fix: cancel the old peripheral in `connect`; every delegate callback checks `isCurrent(peripheral)`.
  4. CI: `|| true` hid xcodebuild's exit code and `test -d MyTracker.app` passes even when compilation fails. Fix: check the exit code, `BUILD SUCCEEDED`, and the app binary.
  5. "Get steps" before the health capability exchange sent REQUEST_DATA too early, and a lost probe was never resent. Fix: `requestHealthData` sends data requests only after `health-ready`; otherwise re-sends the probe with an "not ready yet" message.
  6. Frames longer than iOS's write limit weren't noticed (low risk: band MTU 500, iOS limit 512). Fix: `pump()` reports it as a write-error message.
- Guarded by: `session.test.ts` "Get steps before the health channel is ready" (5); CI step (4); iPhone re-test checklist in the Cycle 1 file (1–3, 6).

### BUG-003: Dev launcher "SSL error" with a manually typed server URL
- Found: 2026-12-26, cycle 1 task 6, owner's first dev-build launch
- Status: Fixed (2026-12-26), not a code bug
- Feature: [band-connection](../features/band-connection.md) (setup)
- Steps to reproduce: dev launcher → Enter URL manually → `192.168.1.4:8081` without `http://`.
- Expected: app loads.
- Actual: "an SSL error has occurred and a secure connection to the server cannot be made"; no request reached Metro.
- Cause: without a scheme the launcher tried `https`; Metro only serves plain `http`. ATS is fine (`NSAllowsLocalNetworking: true` in the IPA).
- Fix: type the full `http://<PC-IP>:8081`. Added to the install guide.
- Guarded by: install guide step 6.

### BUG-002: Band connection fails: "Peer removed pairing information"
- Found: 2026-12-26, cycle 1 task 6, owner's first Band lab test
- Status: Fixed (2026-12-26), not a code bug
- Feature: [band-connection](../features/band-connection.md)
- Steps to reproduce: the iPhone still holds an old pairing with the band; reset the band; connect from the Band tab.
- Expected: pairing popup, then connected.
- Actual: protocol log `connection: failed (Peer removed pairing information)` about 0.3 s after `connecting`.
- Cause: the band's reset erased its pairing keys, but iOS kept its own copy, so the encrypted link is refused.
- Fix: iPhone Settings → Bluetooth → Galaxy Fit3 → ⓘ → Forget This Device, then scan again; the pairing popup appears and the band connects. Added to the install guide.
- Later: the Band lab could show this hint when it sees this exact message.
- Guarded by: install guide troubleshooting.

### BUG-001: App fails to load in Expo Go: "Unable to resolve expo-secure-store"
- Found: 2026-12-26, cycle 0, owner's first test on iPhone XR
- Status: Fixed (2026-12-26)
- Feature: [auth](../features/auth.md)
- Steps to reproduce: start the dev server, open the app in Expo Go.
- Expected: sign-in screen.
- Actual: red error screen; Metro log: `Unable to resolve "expo-secure-store" from "@clerk/expo/dist/token-cache/index.js"`.
- Cause: `clerk init` did not install `expo-secure-store`, an optional peer of `@clerk/expo` that `@clerk/expo/token-cache` needs.
- Fix: `npx expo install expo-secure-store` (adds its config plugin to `app.json`). Checked the other peers Clerk loads for our flows (expo-auth-session, expo-web-browser, expo-constants): all present.
- Guarded by: `npx expo export --platform ios` must bundle with no errors before any device test (also confirms no `sk_` secret in the bundle).

### BUG-009: Settings test reports BAD although the band took the change
- Found: 2026-12-27, cycle 7, owner's first Settings test on the iPhone
- Status: Fixed in code (2026-12-27), waiting for a re-run
- Feature: [band-settings](../features/band-settings.md)
- Steps to reproduce: Band lab → Settings test.
- Expected: each change read back with its new value.
- Actual: `TEST BAD alwaysOn: set true, read undefined` (also raise/touch to wake, auto brightness, timeout, vibration, sleep and theatre mode). Brightness ended at level 2 instead of 5.
- Cause: on firmware AZA3 the single read requests (06, 07, 03) are answered with an empty ack (46, 47, 43) and 0b/0d get no reply; only "read all settings" (20) returns values. Fit3-App's single-read parsing doesn't match this band. Brightness: turning auto brightness on and off leaves the level where auto set it.
- Fix: `readBackRequest` returns read-all (20) for every setting, null for sleep/theatre (checked by eye); the test puts brightness back after the auto-brightness check.
- Test: `settings.test.ts` "reads back with read-all-settings", "ignores the empty ack"; `session.test.ts` sleep mode sends no read-back.

### BUG-010: A call during another call (WhatsApp) doesn't reach the band
- Found: 2026-12-27, cycle 7, owner on a WhatsApp call got a phone call; the band showed nothing
- Status: Fixed in Swift (2026-12-27); **needs a new build** to reach the phone (builds at the end, D-076)
- Feature: [call-alerts](../features/call-alerts.md)
- Cause: `Fit3CallMonitor` tracked one call (`ringing`). An answered incoming WhatsApp call (CallKit) stayed in it until it ended, so the next incoming call was ignored. (The band may also have been disconnected then, see BUG-011.)
- Fix: track every incoming call (`incoming[uuid] = answered`); the newest ringing call is the one the band shows (`bandCall`); only its answer/end/missed goes to the band, so ending the WhatsApp call doesn't stop the new call ringing.
- Test: Swift has no unit tests here; device check after the next build: be on a WhatsApp call, get a phone call → band rings.

### BUG-011: After a reload in the dev build the band shows "not connected" and doesn't come back
- Found: 2026-12-27, cycle 7 (twice); swiping the app away and reopening fixes it
- Status: Fixed in Swift (2026-12-27); **needs a new build**. Only the dev build reloads JavaScript; the Release build is not affected in normal use.
- Cause (likely): the reload restarts JavaScript but the native Bluetooth link stays up. The app's reconnect calls `connect` on a peripheral that is already connected; the band sends its handshake only on a new connection, so setup never starts.
- Fix: `connect` drops a link that is still connected/connecting and connects again when iOS reports it gone (`reconnectAfterDrop`); Disconnect clears the flag.
- Test: device check after the next build: Reload in the dev build → band reconnects by itself.

Note 2026-12-27: the owner's error log had one entry, `ReferenceError: Property 'GOALS' doesn't exist` (08:43, Fast Refresh): the Today screen was reloaded while the goals change was half saved (import changed, the `useGoals()` line added a few seconds later). Not in the current code; safe to clear.

### BUG-012: Sleep page shows a daytime nap as "Last night"
- Found: 2026-12-27, cycle 7 design review (owner's screenshot)
- Status: Fixed (2026-12-27), owner checked on the iPhone
- Feature: [health-data](../features/health-data.md), screen [sleep](../screens/sleep.md)
- Actual: Sleep page "Last night: Asleep 2h 18m, 10:42 AM – 1:01 PM" while Today showed 8h 09m.
- Cause: `sleepNight` took the latest episode that ended in the day (the nap), not the night; Today sums all episodes of the day.
- Fix: `sleepDay` returns the longest episode as the night (with stages), the others as naps, and the day total (same as Today).
- Test: `detail.test.ts` night + nap.

### BUG-013: Cycle 7 code review (6 findings)
- Found: 2026-12-27, cycle 7, `/code-review` (high) on `feature/backend-ipad...feature/band-settings`; security review: no vulnerabilities
- Status: Fixed (2026-12-27); the two Swift fixes ship with the final build (D-096)
- Findings and fixes:
  1. Band settings page said "didn't confirm" 6 s after a confirmed change. Fix: a timeout counts only if the band hasn't reported since the change.
  2. Swift `reconnectAfterDrop` could stay set (Bluetooth off, failed connect) and hide a later real disconnect. Fix: drop-and-reconnect only for a live link; flag cleared on Bluetooth off, failed connect and normal connect.
  3. Swift: with two ringing calls, ending the newer one lost the older one on the band. Fix: calls kept in order; the newest still-ringing call is shown again.
  4. Forget this band kept the old band's settings, faces and "goals sent" marker, so a new band never got the goals. Fix: `clearBandData` on forget and when a different band is remembered.
  5. A Shortcut sent as Phone ignored the Call alerts switch. Fix: `alertDecision(..., callAlertsOn)`; quiet hours still don't apply to it (like calls, D-092).
  6. A goal change made while the band was answering the previous one was never sent. Fix: retry after the band's answer or the 15 s timeout; in-flight cleared on disconnect.
- Security note applied: Shortcuts app names are checked with hasOwnProperty, not `in`.
- Test: `alert-filter.test.ts` "Shortcut sent as Phone"; 148 tests.


### BUG-014: Steps, calories and heart rate stop updating in the evening
- Found: 2026-12-27, cycle 8, owner on the iPhone (dev build run 52100793610): "when the band reconnected the steps and other things are not updating"
- Status: Fixed (2026-12-27); owner checked after a reload: steps match the band
- Feature: [health-data](../features/health-data.md)
- Actual: Today stayed at 591 steps; Band page "Steps today —" although the log showed type 7 (12,735 B) and type 10 (7,347 B) arriving on every sync.
- Cause: `parseStepIntervals` and `parseVitals` stopped after 128 records and then rejected the whole message. The band sends the whole day in one message: ~219 step minutes (58 B each) and ~160 heart-rate records (46 B each) by evening, so every sync after ~128 records saved nothing. Not related to reconnecting; it started once the day had enough records.
- Fix: cap raised to 10,000 records (`MAX_RECORDS`); the message length ends the loop first. The sleep parser already used 10,000.
- Test: `health.test.ts` and `vitals.test.ts` parse 1,440 records (a whole day); 180 tests.

### BUG-015: Cycle 8 code review (5 findings + 2 privacy notes)
- Found: 2026-12-27, cycle 8, `/code-review` (high) on `main...feature/band-extras`; `/security-review`: no vulnerabilities
- Status: Fixed in code (2026-12-27); the Swift fixes ship with the next build
- Feature: [band-extras](../features/band-extras.md)
- Findings and fixes:
  1. Swift `Fit3Volume`: slider steps in the first 0.1 s could be undone by the late first set. Fix: the delayed block sets the newest wanted value; no second view while one is being set up.
  2. `outputVolume` can be stale while our audio session is inactive. Fix: activate the session (playback, mix with others) before reading.
  3. The cached slider step stayed after a burst, so a later move started from an old volume. Fix: cleared when the 400 ms report runs.
  4. The band's slider started at a fixed 8. Fix: the real volume is given to the session when the health channel is ready.
  5. Find my phone: a failed audio start left the vibration timer running; a second start added another. Fix: start only when neither sound nor vibration runs.
  6. (privacy) With location off, saved coordinates still went to Open-Meteo. Fix: no fetch without permission.
  7. (privacy) The shareable log showed the city (weather line and weather frame). Fix: weather frames show only header + length, no place name in the log line.
- Test: `session.test.ts` weather log hidden; 183 tests.
