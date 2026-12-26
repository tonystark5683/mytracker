# Cycle 02: Health data + Today screen

Dates: planned from 2026-12-26
Branch: `feature/health-today` (from `main` after Cycle 1 is merged)
Status: **Done 2026-12-26, except the sleep check (on hold, D-054)**; approved 2026-12-26 (D-035 cycle choice; D-036 expo-sqlite, D-037 all metrics, D-038 react-native-svg rings, D-039 sync on open + pull-to-refresh)

## Goal

The app keeps the band's health data on the phone and shows today's numbers on a real Today screen in Midnight Pop, instead of only the Band lab.

## Done when

- [ ] Decoders for heart rate (10), sleep episodes (16), sleep stages (17), stress (19), SpO2 (112), and the extra step fields (distance, calories), each unit-tested.
- [ ] Health records are saved on the phone, survive an app restart, and are de-duplicated (same record twice = stored once).
- [ ] The band is acked only after the data is saved (so a crash can't lose data the band thinks we have).
- [ ] Today screen shows steps, distance, calories, sleep last night, heart rate, stress and SpO2 (whatever the band has sent), the battery and the last sync time.
- [ ] On the iPhone after a night wearing the band: steps, last night's sleep total and the latest heart rate match the band's own screens (within the band's rounding). Written down here.
- [ ] Docs: feature `health-data`, screen `today`, progress, decisions, bug log, learning.html.

Out of scope (later): Heart/Sleep/Steps detail screens, backend + MongoDB, iPad, background sync, notifications.

## How it works

- Protocol (TypeScript, no React): new decoders in `src/band/protocol/vitals.ts` and `sleep.ts`, following Fit3-App's layouts (research/02, "Health record layouts"). `BandSession` emits typed `health-records` events instead of only `steps`.
- Storage: a small `src/health/store.ts` with one table per record kind, keyed by start time (and episode UUID for sleep). Engine: `expo-sqlite` (D-036).
- Link: `useBandLink` saves the records, then sends the ack. The session gets a "deferred ack" mode for that.
- Sync: when the app opens and the band is ready, and on pull-to-refresh on Today (D-039).
- Today screen: `src/app/(home)/index.tsx` becomes Today (design: `design/e-midnight-pop.html` screen 2), reading from the store. Empty states for metrics the band hasn't sent yet. Reduce Motion turns animations off.

## Plan (approved by owner on 2026-12-26)

| # | Task | Files | Test |
|---|---|---|---|
| 0 | Capture: after a night wearing the band, Get steps in the Band lab; owner shares the log, so we have real type 10/16/17/19/112 bytes. Personal values are replaced before they go into test vectors | Band lab (exists) | Raw log, kept out of git |
| 1 | Decoders for 10, 16, 17, 19, 112 + step distance/kcal; sleep total from stages | `src/band/protocol/vitals.ts`, `sleep.ts`, `health.ts`, tests | Jest with Fit3-App-style vectors and our anonymised capture |
| 2 | Session emits typed records; ack after save | `session.ts`, tests | Jest: ack only after `confirm()` |
| 3 | Store on the phone with expo-sqlite | `src/health/store.ts`, tests | Jest for the merge/dedupe logic; restart check on iPhone |
| 4 | Today screen (Midnight Pop) + sync on open / pull-to-refresh | `src/app/(home)/index.tsx`, `src/components/today/*` | tsc, lint, iOS bundle, VoiceOver labels |
| 5 | Native build with expo-sqlite + react-native-svg; Sideloadly reinstall | workflow (exists) | Green run |
| 6 | Device check after a night with the band | cycle file | Owner compares with band screens |
| 7 | `/code-review`, `/security-review`, docs, learning.html, commit, merge | | |

## Risks

- **Heart rate, sleep, stress, SpO2 only arrive if the band measured them.** After the reset, only steps arrived. We need at least one night of wearing it (with sleep and heart rate tracking on in the band's settings) before task 0.
- Types 5, 134, 149 aren't documented anywhere. We keep their raw bytes in the log but don't show them.
- Sleep totals: the band's own number may differ from ours (Gadgetbridge and Fit3-App both had sleep-total bugs). We compare with the band's sleep screen.
- New native packages (storage, charts) need a new GitHub build and Sideloadly reinstall. GitHub's Mac queue was slow today.
- Licence: decoders follow Fit3-App (GPL-3.0-only). Fine for personal use (golden rule 9); note the source in a comment.

## Log

- 2026-12-26: Researched record layouts (research/02 "Health record layouts"). Drafted this plan while Cycle 1's re-test build waited for a GitHub Mac.

- 2026-12-26: Task 1 done: `vitals.ts` (types 10, 16, 19, 112) and `sleep.ts` (type 17 stages, merge/dedupe, totals per day), tests ported from Fit3-App's own test cases. 57 Jest tests pass (15 new), tsc clean. Steps already had distance and kcal. Not committed yet.
- 2026-12-26: Added `expo-sqlite` ~58.0.20 (config plugin added to app.json) and `react-native-svg` 15.16.0 with `npx expo install`; expo-doctor 20/20, tsc, 57 tests pass. `npm audit --omit=dev`: 6 moderate, 2 high, from react-native-svg → css-select (css-what, domutils: only used when parsing SVG/CSS strings; we draw rings with components, no untrusted SVG) and expo → @expo/fingerprint → minimatch (build tooling). Not exploitable in our use; recheck when updating. Build moved to `macos-26-intel` (D-041). One combined build for Cycle 1 fixes + these packages (D-042).
- 2026-12-26: Task 2 done: `BandSession` emits a numbered `health-records` batch for every SYNC_DATA (steps, vitals, sleep episodes, stages). Option `ackAfterSave` holds the SYNC ack until `confirmRecords(batch)`; default still acks at once (band-link switches it on with the store in task 3). 60 tests pass.
- 2026-12-26: Task 3 store logic done: `src/health/store.ts` (migrate with PRAGMA user_version + WAL, `saveRecords` in one transaction with INSERT OR REPLACE keys, `todaySummary`). Tested against real SQL using Node 22's built-in `node:sqlite` behind the same async interface as expo-sqlite (`__tests__/node-db.ts`). 66 tests pass. Still to do: hook it into the app (SQLiteProvider, band link saves then `confirmRecords`).
- 2026-12-26: Store wired into the app: `(home)/_layout.tsx` wraps the tabs in `SQLiteProvider` (`health.db`, `onInit={migrate}`) and a shared `BandProvider`; `useBand()` replaces per-screen `useBandLink()`. Each `health-records` batch is saved, then `confirmRecords` acks the band (same session only); a failed save logs and leaves the band to resend. `savedVersion` tells screens to reload. tsc (confirms expo-sqlite's `SQLiteDatabase` fits `HealthDb`), lint, 66 tests, iOS bundle export pass; bundle secret scan: only a false match inside Clerk's "Metamask_test" text.
- 2026-12-26: iPhone check with the combined build: health batches saved, then acked; no save errors. **First heart rate from the owner's band** (type 10, 677 B; first record = 41 bytes with fields 1, 2, 5, 3, 32–35, 37, 151, 153 exactly as Fit3-App's widths; value 86). Band resends the full day on every connect (REQUEST_DATA full exchange) → dedupe by key works; follow-up: last-sync cursor.
- 2026-12-26: Cycle 1 merged to `main` by the owner (PR #1). New branch `feature/today-screen`. Owner decisions: D-044 goals, D-045 Settings page via gear (account, goals, band, personal health info, about), D-046 auto-reconnect to the remembered band, D-047 these are JS-only (no new build).
- 2026-12-26: Task 4 built: store v2 (`settings` table, active minutes), band link remembers the band + reconnects on open/foreground + `sync()` + `forgetBand()`; routes now `(home)/_layout` (providers + Stack) → `(tabs)` (Today, Band) + `settings`; components Rings, PunchTile, CalmCard; Today and Settings screens. 69 tests, tsc, lint, iOS bundle pass. Waiting for the iPhone check.
- 2026-12-26: First iPhone screenshots (dark): Today shows real data (693 steps, 0.5 km, 34 active min, heart 95 bpm range 71–107, SpO2 99 %, stress 80, 26 kcal, battery 89 %, "synced just now"); Settings shows account and the remembered band. Sleep empty (no night since the reset). Fixed: tab bar used the starter's blue; now Midnight Pop (accent icon, muted labels). The pink floating gear is Expo's dev-menu button (dev builds only).
- 2026-12-26: Owner accepted the Today and Settings screens ("looks good, move forward"). Owner asked about mobile best practices (battery, stability, crashes) → D-048, D-049, golden rule 10. Quick fixes done: on-phone crash log (store v3 `app_errors`, newest 200, `crash-log.ts`, global JS error handler, error boundary with "Try again" on the signed-in screens, Error log card in Settings with Share/Clear); scanning stops after 30 s or on connect; protocol log kept in a ref and copied to screen state only while the Band tab is open. 71 tests, tsc, lint, iOS bundle pass.
- 2026-12-26: Owner checked the app on the iPhone: everything good. Sleep vs the band put on hold (D-054). Pushed for the owner to merge together with Cycle 3.

## Test results

- Unit tests:
- Device checks (iPhone XR + band), with what was seen:
- `/code-review` findings and fixes: task 4 branch review: 5 findings (BUG-005: reconnect loop, Disconnect not sticking, fatal crash not saved, sync doing nothing while connecting, personal info lost on back), all fixed. `/security-review`: no vulnerabilities; notes: shared error log may contain messages/dev file paths (skim before posting publicly), band iOS id stored on the phone (not a secret), sign-out keeps local data.

## Docs updated

- [ ] Feature docs
- [ ] Screen docs
- [ ] progress.md
- [ ] decisions.md
- [ ] bug-log.md

## Follow-ups for next cycle

- **Reliability & battery cycle (D-048), before background syncing:** what the app does in the background (the band's `media 010102` every few seconds wakes it), a full-day battery measurement in iPhone Settings → Battery, disconnect or quiet mode when backgrounded if needed.

- Send a last-sync cursor in REQUEST_DATA (params 4/5) so the band sends only new records.
