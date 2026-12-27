# Cycle 07: Band settings and polish

Dates: planned from 2026-12-27
Branch: `feature/band-settings` (from `feature/backend-ipad`; all merged to `main` together at the end)
Status: **In progress** (approved 2026-12-27; D-076 to D-084)

## Goal

From the Band tab, the owner changes the band's display, vibration, modes, wrist, button, watch face and goals, finds the band, and chooses which alerts reach it. Then every screen gets a design, animation and battery pass, ready for one final build and release.

## Starting point

- Cycles 1 to 6 work on the iPhone (dev build). Cycle 6 (server) is on `feature/backend-ipad`, not merged yet.
- iPad work is parked until the iPhone app is finished (D-076).
- The owner keeps testing with the dev build; one Release build at the end (D-076).

## Research (2026-12-27)

Sources: yuriyurin/Fit3-App `Fit3SettingsCodec.kt`, `Fit3ActivityGoalCodec.kt` and their tests (firmware R390XXU0AZA3, the same as the owner's band); GokulArumugam/Fit3Bridge `WatchFaceCodec.swift` (an iPhone port). Both GPL-3.0-only, credited in the files we port, like the earlier protocol code.

| Setting | Service, message | Notes | Risk |
|---|---|---|---|
| Read all settings | 11, msg 32 (full settings) | Reply: count byte, then id/value pairs; params 5, 6, 14–18 are 2-byte little-endian | Low |
| Brightness 1–10 | 11, msg 5, param 7 | Levels, not percent | Low |
| Auto brightness, always-on, raise to wake, touch to wake | 11, msg 6, params 8, 9, 10, 11 | msg 5 for these is acked but ignored | Low |
| Screen timeout 4/7/10/15/30 s | 11, msg 7, param 14 (2-byte) | Reply sends it as 1 byte | Low |
| Vibration strength | 11, msg 3, param 2 | | Low |
| Double-press action | 11, msg 8, param 17 (2-byte) | Action ids to map in the PC test | Medium |
| Wrist side, button side | 11, msg 10, params 20, 21 | | Low |
| Sleep mode, theatre mode | 11, msg 11 / 13, params 22 / 27 | Sent as a **response**, not a request | Medium |
| Watch faces | 6: list `00`/`01`, current `02`, set `03 04 <id> 1d <style>` | Only faces already on the band; installing needs Bluetooth Classic (not on iPhone) | Low |
| Goals: steps, active minutes | Health goal dataset (Fit3ActivityGoalCodec) | Calories goal left as the band has it | Medium |
| Find my band | No band command known | Use our call alert: ring "Find my band" until stopped (D-078) | Low |
| Heart-rate frequency, high-HR alert | **Not in any source** | Later, from an Android Bluetooth capture (D-079) | High |

## Done when

- [x] Each setting changes on the band and the app reads back the same value (Settings test run 2 + Band settings page, 2026-12-27). Sleep/theatre left out (D-086).
- [x] Watch face switch works from the app.
- [x] Changing goals in the app changes the band's step and active-minute goals.
- [x] Find my band rings until stopped from the band or the app.
- [x] Alert switches (Calls, Messages, Mail, Other) and quiet hours block alerts as set (Messages + quiet hours verified 2026-12-27).
- [ ] Design and animation pass done on every screen, dark and light, Reduce Motion checked.
- [ ] A day's battery use read and acceptable to the owner.
- [x] Sleep check (D-054) and call test (D-069) done on the band: call test D-085, sleep check D-098.
- [ ] Tests, typecheck, lint pass; code and security reviews done; docs and learning.html updated.

## Plan (approved by owner on 2026-12-27)

| # | Task | Files | Test |
|---|---|---|---|
| 0 | ~~PC session~~ replaced by D-084: **Band lab → Settings test** in the dev app (change, read back, restore; results in the protocol log). PC tool also got a `--settings` mode for later | `tools/fit3-pc/`, `src/band/settings-test.ts`, Band lab | Owner runs it, shares the log |
| 1 | Settings codec in TypeScript: full-settings read, every setter, reply decoder | `mobile/src/band/protocol/settings.ts` | Unit tests with Fit3-App vectors and PC-captured bytes |
| 2 | Watch-face codec: list, current, set | `mobile/src/band/protocol/faces.ts` | Unit tests |
| 3 | Goals codec: steps + active minutes | `mobile/src/band/protocol/goals.ts` | Unit tests |
| 4 | Wire into `BandSession` and `band-link`: read settings and faces on connect, write then read back, sync goals when they change in Settings | `session.ts`, `band-link.ts` | Fake-band session tests |
| 5 | **Band settings page** opened from Settings → My band (D-087) (Midnight Pop calm cards: Display, Vibration, Wear, Button, Watch face, Goals; sleep/theatre left out, D-086); greyed out with last values when disconnected | `src/app/(home)/band-settings.tsx`, components | tsc, lint, owner on iPhone |
| 6 | Find my band: a call-style ring "Find my band" with a Stop button | `band-link.ts`, Band tab | Owner on iPhone |
| 7 | Alert switches per source + quiet hours (start/end time), checked before anything is sent to the band | `store.ts` settings, `band-link.ts`, Settings → Alerts | Unit tests for the filter; owner on iPhone |
| 8 | Design review of every screen against Midnight Pop, dark and light | screens | Owner screenshots |
| 9 | Animation pass: entry, draw-in, press, Reduce Motion fallback on every screen | screens, components | Owner on iPhone |
| 10 | Battery and background check: a day of normal use, read iOS Settings → Battery and our Background activity; tune keep-alive/sync timing only if needed | — | Owner reading |
| 11 | Sleep check (D-054) and call test (D-069) | — | Owner on band |
| 12 | Code and security reviews, docs, learning.html, progress | docs | — |

Later (not this cycle): heart-rate frequency and high-HR alert from an Android capture (D-079); iPad layout (D-076).

## Log

- 2026-12-27: Scope chosen by the owner (D-076 to D-083). Research done: sources above. Plan written and approved.
- 2026-12-27: Branch `feature/band-settings`. PC tool `--settings` mode written; its self-checks pass on Fit3-App's vectors (12 new). Then found that moving the band to the PC and back needs two band resets → owner chose testing in the dev app instead (D-084).
- 2026-12-27: Tasks 1–4 done in code: `settings.ts` (service 11), `faces.ts` (service 6), `goals.ts` (health), wired into `BandSession` (full-settings read after setup, change + read-back, faces list/select, goals waiting for the health channel, find-band ring) and `band-link` (state `bandSettings`, `faces`, `findingBand`; actions; event waiters). `settings-test.ts` + Band lab buttons **Settings test** and **Find band**. Goals use the app's GOALS (10,000 steps / 30 min) until goal editing exists. Tests: 132 pass (14 codec + 9 session new); tsc and lint clean. Not committed yet.

- 2026-12-27 08:27: **Settings test run 1 on the iPhone** (owner's log): read all settings OK (brightness 5, auto off, AOD off, raise on, touch on, timeout 7 s, vibration 0, double press 1, left wrist, button right); brightness 3 OK; wrist and button side OK (via read all); 7 watch faces listed, switch to face 22 and back OK; **goals 10,000 / 30 accepted** (band replied C2 … 01); **find my band rang** (owner confirmed). "BAD" for display toggles, timeout, vibration, sleep/theatre: the band answers single reads (06, 07, 03) with an empty ack (46, 47, 43) and 0b/0d not at all, so the test never saw a value (BUG-009). Brightness ended at 2: auto brightness on → off left the level there. Fixed: read back with read-all (20); sleep/theatre checked by eye; test puts brightness back after the auto-brightness check. A real call came in during the test (call alert path ran). Unknown band messages seen: settings `102000`, `232001` (not handled).

- 2026-12-27 08:35: **Settings test run 2: 14 OK, 0 BAD, everything put back.** Read back via read-all works for brightness, always-on, raise/touch to wake, auto brightness (level put back after), timeout, vibration, wrist, button; faces list + switch; goals accepted; find my band rang. Owner saw: brightness changed; **always-on stored as on but the screen didn't stay on** (test waited 5 s, timeout is 7 s: check again from the Band tab); **sleep and theatre mode did not turn on** (response-type message ignored by this band). Owner confirmed the band showed the real call during run 1: **call test D-069 passed**.

- 2026-12-27: Committed and pushed tasks 0–4 (`1426ff8`). Owner: drop sleep/theatre (D-086), own Band settings page (D-087), layout as proposed (D-088), goals editable in Settings (D-089), last values greyed out when disconnected (D-090), vibration Normal/Strong, double press hidden (D-091).
- 2026-12-27: Task 5 in code: `band-settings.tsx` page, `Stepper` component, editable Daily goals (`health/goals.ts`: `GoalsProvider`, `useGoals`, settings keys `goals.*`); goals sent to the band 1.5 s after the last change and on connection if the band doesn't have them (`goals.bandSent`); band settings and faces remembered (`band.settings`, `band.faces`). Today and Steps use the editable goals. iOS bundle builds.
- 2026-12-27: After a Reload the band showed "not connected" and didn't appear in Scan; tapping it in iOS Settings → Bluetooth says "Connection Unsuccessful" (expected: only the app can connect). Swiping the app away and reopening reconnected it (later BUG-011).
- 2026-12-27: **Band settings page verified on the iPhone by the owner:** brightness, watch face switch, **always-on display** (stays on after lowering the wrist), Daily goals change updated the band. Tasks 5 and 6 done. Committed `469f2de`.
- 2026-12-27: Task 7: `band/alert-filter.ts` (Messages/Mail/Other switches, quiet hours across midnight, calls still ring; D-092 to D-094), Shortcuts requests filtered in `band-link`, switches + From/Until in Settings → Alerts on the band. **Owner verified: Messages switch and quiet hours work.** Caller name can't be shown (iOS never tells apps). Error log entry = Fast Refresh mid-edit (bug-log note). BUG-010 (call during a WhatsApp call) and BUG-011 (stale link after a dev reload) fixed in Swift, ship with the final build (D-096). Today status pill decided (D-095). Committed `f2c2753`. 142 tests.

- 2026-12-27: Task 8 started: **Today status pill** (D-095) checked by the owner (connected, Bluetooth off); battery chip kept next to the gear (D-097). **Sleep check passed** (D-098): 8 h 09 m and stages match the band. 146 tests.

- 2026-12-27: Design review, automatic pass: colours OK (only white-on-gradient and ring colours fixed), Reduce Motion OK (Reanimated entering animations follow the system setting), touch targets raised to 44 pt (status pill, Segmented), Band lab label 12 → 13 pt; 3 unused starter files removed (D-099).
- 2026-12-27: Design review of the owner's dark-mode screenshots (Today, Steps, Heart, Sleep, Settings ×3, Band lab). Today, Heart, Settings good. Fixes (owner chose): **Sleep** shows the night + Naps card + total (D-100, BUG-012: a 10:42–13:01 nap was shown as "Last night"); **Steps** today pre-selected + minimum bar (D-101); **Band tab** becomes "Band" with Band settings / Find my band and a collapsed Developer tools card (D-102). Owner checked all three on the iPhone: look good. Committed `6bbaaf3`. 147 tests.
- 2026-12-27: Task 9 animation pass (D-103): `components/ui/stagger.tsx` (children rise in, soft spring, 60 ms stagger, off under Reduce Motion) on Steps, Heart, Sleep, Settings, Band settings, Band; calm buttons, face chips and stepper buttons shrink when pressed. Sleep stages already wipe in. 147 tests, tsc, lint clean, bundle builds. Owner: animations feel smooth.
- 2026-12-27: Task 12 reviews: `/code-review` high on the Cycle 7 range found 6 issues (BUG-013), all fixed; `/security-review`: no vulnerabilities (hasOwnProperty hardening applied). 148 tests, tsc, lint clean.

## Test results

- Unit tests:
- Device checks (iPhone XR + band), with what was seen:
- `/code-review` findings and fixes: BUG-013 (6 findings, all fixed); security review clean.

## Docs updated

- [x] Feature docs (band-settings, notifications: plan)
- [x] Screen docs (band, settings)
- [x] progress.md
- [x] decisions.md
- [x] bug-log.md (BUG-009 to BUG-011)

## Follow-ups for next cycle

- Heart-rate monitoring settings from an Android Bluetooth capture (D-079).
- iPad layout and iPad test (D-076).
- Final Release build, merge everything to `main`, Render deploys from `main`.
