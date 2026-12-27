# Progress

Updated: 2026-12-27 (afternoon). This file is the hand-over for a fresh session or after `/compact`: read it first.

## Resume here

- **Latest (2026-12-27, evening): Cycles 6 + 7 merged to `main` (PR #4, `9365f03`); Render deploys from `main` (healthy, `API_URL` set) (D-104). Release build run 52093426833 from `main` started → install with Sideloadly, then battery check on the Release app.** Before: Done and verified on the band/phone: band settings (Settings test 14/14, Band settings page), editable goals sent to the band, find my band, alert switches + quiet hours, call test (D-085), sleep check (D-098), Today status pill + battery chip, design review fixes (Sleep night + naps BUG-012, Steps, Band page with Developer tools), animation pass. Reviews: BUG-013 (6 fixes), security clean. 148 tests. **Waiting:** owner's battery reading after a day (iOS Settings → Battery + app Background activity). **Ships with the final build (D-096):** Swift fixes BUG-010/011/013. Then: Cycle 7 wrap-up, merge Cycles 6+7 to `main`, final Release build (D-076), iPad, heart-rate settings from an Android capture (D-079). Plan: [cycle-07](../dev-cycles/cycle-07-band-settings-polish.md): band settings (display, vibration, sleep/theatre mode, wrist/button, double press, watch faces, goals synced to the band, find my band via call ring) + alert switches per source and quiet hours + polish (design review, animation pass, battery check, sleep check + call test). Decisions D-076 to D-083. No builds until the end (D-076): the owner uses the dev build (needs the PC dev server: `npx expo start --dev-client --lan` in `mobile/`, launcher URL `http://192.168.1.4:8081`). iPad parked. Heart-rate settings later from an Android capture (D-079). Protocol sources cloned (untrusted, read-only) in the session scratchpad: Fit3-App, Fit3Bridge, FitBridge; re-clone if gone. Branch for Cycle 7: ask the owner (recommended `feature/band-settings` from `feature/backend-ipad`).
- **Exactly where we stopped (2026-12-26, evening):** **Cycle 1 task 6 PASSED on the iPhone XR.** MyTracker (dev build, Sideloadly, owner's Apple ID) connects to the band, pairs, handshakes (MTU 500), sets time (owner confirmed), battery matches, and steps match: **app 120 = band 120**. Details in the Cycle 1 file, "Task 6". Setup snags BUG-002 (forget band on iPhone after reset) and BUG-003 (type `http://` in the launcher) are logged and in the install guide.
- Dev server for the dev build: `npx expo start --dev-client --lan` in `mobile/`, iPhone launcher URL `http://192.168.1.4:8081`. The app's signature expires 7 days after install (2027-01-02): re-install with Sideloadly.
- **Task 7 in progress:** code review found 6 bugs (BUG-004), all fixed in code; security review clean. Owner decisions D-031..D-034: `learning.html` local (gitignored), direct merge to `main` (no PR), fix bugs before merging, keep "(F7B1)"/step details, no history rewrite.
- **Cycles 1–5 merged to `main` (PR #3, 2026-12-27).** Builds of `main` both **succeeded**: dev run 52003003518 (BUG-007 Swift fixes compile; `MyTracker-dev.ipa`) and **Release** run 52003145800 (`MyTracker-release.ipa`, 19.8 MB: `main.jsbundle` inside, no dev launcher, Send to band action inside, no secret keys; Clerk key from the GitHub secret). Both in `C:\Users\Procastinator\Desktop\MyTracker-build\`. **Owner next:** install the Release build (works without the PC), test the call alert (D-069), after a day read Settings → Background activity; sleep check on hold (D-054). Builds are manual only (D-066). Next cycle candidates: backend + MongoDB + iPad, band settings.
- **Cycle 6 (backend + iPad)** on `feature/backend-ipad` (all pushed; Render auto-deploys this branch): server **https://mytracker-wshu.onrender.com**. iPhone upload **verified** (counts on the server: 51 steps, 53 vitals). Reviews done: BUG-008 (9 fixes: per-collection cursor + 60 s overlap, skip invalid records, rate limit, crash-safe migration, etc.), security clean. Backend 11 tests, app 109. **Still to do:** owner adds `API_URL` on Render (keep-awake); owner tests again with the dev build after the redeploy; iPad needs a Release build (owner said not yet, D-075); old secret copies kept (D-075); merge to `main`, then switch Render to deploy from `main`. Notes: Clerk dev instance (production later), Atlas open to any IP → DB user limited to `mytracker`. [cycle-06](../dev-cycles/cycle-06-backend-ipad.md)
- **Cycle 2 approved** (owner chose to move on while the build waits): [dev-cycles/cycle-02-health-and-today.md](../dev-cycles/cycle-02-health-and-today.md). D-035 Health data + Today; D-036 expo-sqlite; D-037 all metrics (steps+distance+kcal, HR, sleep+stages, stress, SpO2); D-038 react-native-svg rings; D-039 sync on open + pull-to-refresh. Record layouts in research/02 "Health record layouts". Branch `feature/health-today` from `feature/band-link-proof` (rebase onto `main` after Cycle 1 merges). Tasks 1–3 done and committed locally on `feature/health-today` (f37ab2b decoders, 9fbf71d typed batches + ackAfterSave, 83216ce store, 9211f3d save-then-ack wiring + shared BandProvider). 66 tests. Not pushed (a push starts a build). Combined build run **51963966325** (macos-26-intel) in progress: when green, download IPA, owner reinstalls, re-tests (Cycle 1 checklist; saving now also active). Next: task 4 Today screen (midnight-pop skill, design/e-midnight-pop.html screen 2). **Caching (D-043) committed locally as 75ae68d: push it only AFTER run 51963966325 finishes** (a push to the same branch cancels the running build); the first cached build fills the caches, later ones are faster. learning.html: new section `#builds` (9b) + glossary terms + prompts 63–67. Owner will raise the PR from `feature/health-today` to `main` and merge it themselves (recommended after the iPhone re-test). Owner to wear the band overnight with HR + sleep tracking on, for task 0 capture.
- learning.html is shared with another session that redesigned it: never delete or replace its text; add new items with `<span class="new-tag">Added</span>`; decisions go in table `#dec-t` too.
- Not committed: the raw protocol logs the owner pasted (they contain the band serial and an account-style id).

## Now

- **Cycle 1 in progress** on branch `feature/band-link-proof` (plan: [dev-cycles/cycle-01-band-link-proof.md](../dev-cycles/cycle-01-band-link-proof.md), approved D-024).
  - Task 0 ✅ PC test against the real band: handshake, firmware R390XXU0AZA3, time sync, battery 95%, health exchange, **110 steps read = band's own count**.
  - Task 1 ✅ Protocol core in TypeScript, `mobile/src/band/protocol/`, **41 Jest tests pass**. Committed `b831263` (pushed).
  - Task 2 ✅ Swift Bluetooth module `mobile/modules/fit3-ble` (transport only; written by hand because `create-expo-module` hung on Windows, D-028). Not compiled yet (needs the Mac build).
  - Task 3 ✅ `app.json`: bundle ID `com.tonystark5683.mytracker`, Bluetooth text, `bluetooth-central`, Clerk plugin with `appleSignIn: false` (D-029), `expo-dev-client`. Introspect shows no entitlements.
  - Task 4 ✅ `.github/workflows/ios-unsigned.yml`, pushed; **first run succeeded** (Xcode 26.6, Fit3Ble compiled with 0 warnings). IPA downloaded to `C:\Users\Procastinator\Desktop\MyTracker-build\MyTracker-dev.ipa`. `gh` installed and signed in as the owner (full path `"C:\Program Files\GitHub CLI\gh.exe"` until VS Code restarts).
  - Task 5 ✅ in code: `src/band/band-link.ts` (`useBandLink`: Fit3Ble events ↔ BandSession, ordered writes) + Band lab screen `src/app/(home)/band-lab.tsx` (second tab "Band", replaced Explore). tsc, lint, iOS JS bundle pass. Committed `87d745f` (**not pushed yet**; JS only, no rebuild needed).
  - Owner guide written: [guides/install-on-iphone.md](../guides/install-on-iphone.md) (iTunes+iCloud from apple.com, Sideloadly, remove band from Windows + reset, Developer Mode, trust).
  - **Task 6 ✅ passed 2026-12-26** (steps 120 = 120). Earlier notes: owner installs with Sideloadly (**PC ready, checked 2026-12-26:** iTunes 12.13.12.3 and iCloud 7.21 (apple.com versions, via winget), Apple Mobile Device Service 20.0.1.47 running (installed separately: winget's silent iTunes skipped it), Sideloadly installed by owner from sideloadly.io (winget's copy failed its checksum)). Before: remove band from Windows Bluetooth + reset band; check Clerk Native API. Dev server for the dev build: `npx expo start --dev-client --lan` (an Expo Go-mode server `--go` may still be running from earlier; stop it first).
  - Then task 7 (review, docs, commit/push when owner says). Branch `feature/band-link-proof` is pushed up to `a78fe36`; `87d745f` (task 5) and the learning/hook updates are local only.
- `main` has: research, docs, design system, mobile app with Clerk sign-in (works on owner's iPhone XR in Expo Go). Last pushed commit on main: `92963c6`.

## Next

1. Guide the owner through the install and the first Band lab test; record results in the cycle file.
2. Commit task 5 (band-link + Band lab) after the build result; it doesn't need a new native build (JS only).
3. Write the owner's Sideloadly install guide (iTunes + iCloud from apple.com, Sideloadly, Apple ID, Developer Mode, trust developer).

## Open questions for the owner

1. Small design tweaks to Midnight Pop, if any.
2. The root `.env` (MongoDB URL) moves to `backend/.env` when the backend is created; `CLERK_SECRET_KEY` moves from `mobile/.env.local` to `backend/.env` too.
3. Clerk dashboard → Native applications → Native API may need turning on for the dev build (check in task 3).

## How we work (owner's standing instructions)

- **Ask before assuming**: give options with a recommendation, wait for the answer. Record answers in `planning/decisions.md` (latest D-027).
- Plan → owner approves → build. Docs change with the code: feature/screen docs, this file, the cycle file, decisions, bug log.
- **Keep this file and the cycle file current**, so everything survives a compact.
- **Keep `learning.html` updated** with new decisions (pros/cons), lessons, problems and fixes, and every owner prompt (verbatim).
- Commit/push only when the owner says. Never commit secrets, `.env*`, `captures/` (personal health data, band address), `.venv/`, the owner's root `.vscode/`.
- Public repo: test vectors must not contain the band's Bluetooth address, step counts or time zone.
- Commit attribution line: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Environment facts (PC: Windows 11)

- **Node 22.24.0** via nvm-windows (`nvm use 22.24.0`); Expo SDK 58 needs Node ≥ 22.13. Python 3.11.4. Git identity in repo: `tonystark5683` / `tonystark5683@users.noreply.github.com`. No `gh` CLI.
- **Expo**: owner signed in on PC (`npx expo login`) and in Expo Go (required to open projects). Dev server: `cd mobile && npx expo start --lan`; Expo Go has no manual-URL box, so open with a QR of `exp://<PC-IP>:8081` (PC IP was 192.168.1.4) scanned by the iPhone Camera. A QR PNG was made with `npx qrcode`.
- **Clerk**: app `tracker-fit-band` (`app_3O0WAmTEV7Yp2qU7tSaeLVzEQSg`), dev instance only. Clerk CLI logged in as the owner, telemetry off. Instance set to email code + Google, no password, no phone (D-021). Keys in `mobile/.env.local` (gitignored; never read it).
- **Band**: Galaxy Fit3 "Galaxy Fit3 (F7B1)", firmware R390XXU0AZA3, health protocol 301. **Currently paired with this Windows PC.** It requires bonding ("Insufficient Authentication" without it). Before pairing with the iPhone, the owner must remove it in Windows Bluetooth settings (and probably reset the band).
- PC test tool: `tools/fit3-pc` (venv `.venv` with bleak 3.1.0). Run: `.venv\Scripts\python fit3_pc_test.py` (scans), or add `--address <band address>`; the address is printed by the scan and in `captures/` logs. Keep it out of tracked files. Logs in `captures/`.
- Plugins (project): superpowers (telemetry off), expo, unslop, clerk. Skills: midnight-pop (our design system), ui-ux-pro-max, react-native-design, 8 linked React Native skills. Expo MCP and Clerk MCP need `/mcp` sign-in (optional).
- `create-expo-module` hangs on this PC (Windows) at "Creating the module from template files"; write modules by hand from the template (`npm pack expo-module-template`).
- `expo prebuild --platform ios` is refused on Windows; use `npx expo config --type introspect` to check Info.plist/entitlements.

## Done

- 2026-12-26: Research: iPhone options ([research/01](../research/01-fit3-on-iphone-options.md)), protocol ([02](../research/02-fit3-ble-protocol.md), now with verified facts), licences ([03](../research/03-open-source-references.md)), Claude skills ([04](../research/04-claude-code-skills.md)), free Apple ID install ([05](../research/05-install-with-free-apple-id.md)), Gen Z design ([06](../research/06-genz-design-styles.md)).
- 2026-12-26: Docs system in `.claude/`, hooks (secrets guard, session context), commands `/start-feature` `/log-bug` `/wrap-up`.
- 2026-12-26: Designs v1, A, B, C (Neo-Glass), D (Y2K), comparison `design/index.html`; owner chose **Midnight Pop** = B + A (`design/e-midnight-pop.html`, skill `midnight-pop`).
- 2026-12-26: Plugins and skills installed; stack decided: Expo + Clerk + Express/MongoDB on Render (D-016…D-020). MongoDB cluster created by owner (URL in root `.env`).
- 2026-12-26: `mobile/` created by `clerk init` (Expo SDK 58, RN 0.88, `@clerk/expo` 4.18). Sign-in screen (email code / Google), route guards, placeholder home, Midnight Pop components. BUG-001 fixed (expo-secure-store). Sign-in verified on iPhone XR. Pushed to `main` (`92963c6`).
- 2026-12-26: Cycle 1 planned and approved; tasks 0–1 done and committed on the branch (`b831263`).

## Blockers

None.

## Risks to watch

- iPhone pairing flow for the band is untested (iOS should show a system pairing prompt).
- Free Apple ID: app expires every 7 days; 3-app limit; `bluetooth-central` background mode with a free team unconfirmed.
- GitHub macOS build may need several tries (Xcode version, pods, Clerk native parts).
- JavaScript pauses in the background (fine for Cycle 1, revisit for background sync).
