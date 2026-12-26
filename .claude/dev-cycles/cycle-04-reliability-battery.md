# Cycle 04: Reliability and battery

Dates: planned from 2026-12-27
Branch: `feature/reliability`
Status: **Done 2026-12-27** (merged with Cycle 5, D-070; Release install and counter reading still to do by the owner); approved 2026-12-27 (D-048 cycle; D-055 Release build, D-056 answer screen-state messages, D-057 stay connected for now, D-058 battery measurement skipped for now)

## Goal

Know, with numbers, how much battery MyTracker uses in daily life, cut what's wasted, and decide how the app behaves in the background, before adding background sync, notifications or call alerts.

## Done when

- [ ] The app counts its own background activity (band messages and wake-ups per hour, time connected while in the background) and shows it in Settings.
- [ ] The band's screen-state messages (media service 9, `01 01 xx`) are answered the way Fit3-App does (`57 01 01 xx`), with a unit test, and we know from the counter whether that makes the band send fewer.
- [ ] ~~Battery measured over a full day~~ skipped for now (D-058); check Settings → Battery later if battery seems high.
- [ ] A **Release build** (D-055) installed with Sideloadly: the app opens and syncs without the PC.
- [ ] Background policy: stay connected for now (D-057); the counter's numbers are written here for a later decision.
- [ ] Reviews, docs, learning.html; owner merges.

## Findings so far (2026-12-27)

- `01 01 02` / `01 01 01` on service 9 (Media) are the band's REQ_MEDIA_CHANGED: its screen state (0 closed, 1 visible, 2 always-on display), sent when the screen changes, not on a timer. Fit3-App (GPL-3.0) answers with `57 01 01 <state>` ("Samsung echoes this state"). Not documented whether answering reduces the messages: we test it.
- With `bluetooth-central` in the background, iOS wakes the app for every message from the band while connected. Each wake runs our JavaScript briefly.
- The current app is a **Debug development build**: JavaScript comes from the PC's dev server, so it only works on the home Wi-Fi with the PC on, and it's heavier than a real build. Battery numbers from it would be pessimistic.
- Nobody has published Fit3 battery numbers on iPhone (Fit3Bridge: "Not measured: state restoration after an iOS kill, keep-alive drain").

## Plan (approved by owner on 2026-12-27)

| # | Task | Files | Test |
|---|---|---|---|
| 1 | Background activity counter: per-hour counts of band messages by service and wake-ups while backgrounded, time connected in background; Settings card | `src/health/store.ts` (v4 table), `src/band/band-link.ts`, Settings | Jest on real SQL |
| 2 | Answer the band's screen-state messages (`57 01 01 <state>`) | `src/band/protocol/messages.ts`, `session.ts`, tests | Jest; on the band: counter before/after |
| 3 | Release build (JS inside the app, works away from the PC), D-055 | `.github/workflows/`, app config | Green run; app opens without the PC |
| 4 | Note the counter's numbers after a day of normal use (no battery screenshots, D-058) | this file | Settings card |
| 5 | Reviews, docs, learning.html, push; owner merges | | |

## Risks

- A release build is a native build (~25–45 min on GitHub) and a Sideloadly reinstall; the 7-day signature still applies.
- iPhone Settings → Battery shows percentages per app over 24 h / 10 days; other usage that day affects them. We compare like with like and write down the conditions.
- If iOS kills the app in the background, it won't reconnect until opened, unless we add CoreBluetooth state restoration (native, later if needed).

## Log

- 2026-12-27: Researched media messages and background behaviour (Fit3-App `Fit3MediaCodec.kt`, Fit3Bridge STATUS.md). Plan drafted.
- 2026-12-27: Owner answers: D-055 Release build, D-056 answer screen-state messages, D-057 stay connected, D-058 skip battery measuring for now; D-059 Clerk publishable key copied into a GitHub secret with `gh secret set` (never printed).
- 2026-12-27: Task 2 done: `mediaChangedState`/`mediaChangedReply` in messages.ts, session answers service 9 `01 01 <s>` with `57 01 01 <s>`; tests.
- 2026-12-27: Task 1 done: store v4 `bg_activity` (per-hour messages, wake-ups, connected ms), band link counts in memory while backgrounded and writes on return/hour change; Settings card "Background activity (24 h)". 83 tests.
- 2026-12-27: Task 3: `.github/workflows/ios-release.yml` (Release, JS bundled, checks `main.jsbundle` is inside the app and the Clerk secret is set; manual or on change of the workflow file). Checked: `expo-dev-launcher` is `debugOnly`, so the Release app opens straight into MyTracker.
- 2026-12-27: Task 5: `/code-review` found 3 counter issues (BUG-006), fixed by moving the logic into a pure, tested `BackgroundCounter` (hour splitting, periodic writes, ignores 'inactive'). 89 tests.
- 2026-12-27: `/security-review`: no vulnerabilities (secret never printed, no untrusted input in the workflow, read-only token, no Clerk secret key can reach the app). Notes: the release IPA artifact is downloadable by any signed-in GitHub user for its retention period (contains only public code + the publishable key); Clerk sign-ups could be restricted to the owner; actions pinned by tag, not SHA.

