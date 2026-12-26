# Decision log

Newest last. Never delete an entry: add a new one that replaces it and mark the old one "Replaced by D-0NN".

| ID | Date | Decision | Why | Decided by | Status |
|---|---|---|---|---|---|
| D-001 | 2026-12-26 | Build our own free iPhone app instead of buying Fit3 Bridge | Owner doesn't want to pay | Owner | Final |
| D-002 | 2026-12-26 | Expo + React Native + TypeScript, like Labour-app | Owner's existing skills and setup | Owner | Final |
| D-003 | 2026-12-26 | Bluetooth in a small Swift Expo module (CoreBluetooth); react-native-ble-plx as fallback | All working Fit3 iPhone apps are Swift; background reconnect needs native control. Owner asked for whatever suits the band best | Claude proposed, owner agreed | To confirm in Cycle 1 |
| D-004 | 2026-12-26 | Free Apple ID; build the IPA on GitHub Actions, install with Sideloadly | Free; works from Windows | Owner | Final |
| D-005 | 2026-12-26 | Save data to MongoDB on a **new cluster** with a Node + Express backend | Owner wants data saved and reuses Labour-app's tech. A new cluster keeps the apps separate | Owner | Final |
| D-006 | 2026-12-26 | Version 1: health dashboard, notifications, call alerts, band settings (plus connection, time, battery) | Owner's choice | Owner | Final |
| D-007 | 2026-12-26 | Code from reference projects may be copied, including proprietary FitBridge, because the app is personal and never released | Owner's decision. Claude recommends GPL sources first | Owner | Final |
| D-008 | 2026-12-26 | Owner will reset the band to pair it with the iPhone | Needed for pairing per Fit3Bridge | Owner | Final |
| D-009 | 2026-12-26 | Dark, animated design. Show an HTML preview and get approval before building screens | Owner's request | Owner | Design waiting for approval |
| D-010 | 2026-12-26 | Project docs live in `.claude/`, one file per research topic, feature, screen and dev cycle | Owner's request, so later changes don't break finished work | Owner | Final |
| D-011 | 2026-12-26 | Public GitHub repo `tonystark5683/mytracker`, branch `main` | Owner created it. Public means free macOS builds, and every committed file is visible | Owner | Final |
| D-012 | 2026-12-26 | Local git identity for this repo: `tonystark5683` with GitHub's no-reply email | Keeps the owner's personal email out of a public repo | Claude | Owner said go ahead with the push; explained 2026-12-26. Change any time with `git config user.email` |
| D-013 | 2026-12-26 | Design v2 "Neo-Glass": neobrutalism by day, glass by night, bento layout. v1 kept for comparison | Owner found v1 generic and asked for a Gen Z neobrutalism/glass hybrid | Owner asked, Claude designed | Not chosen; skill archived in `design/archive/` |
| D-015 | 2026-12-26 | Show four design directions side by side: A Soft Pop (clean modern), B Midnight Punch (dark + brutal on Today/Steps/Alerts), C Neo-Glass (v2), D Y2K Chrome (crazy). Comparison page `design/index.html` | Owner asked for 4 designs, confirmed this set | Owner | Replaced by D-016 |
| D-014 | 2026-12-26 | Installed `react-native-design` (project), cloned `awesome-react-native-skills` (global), wrote our own `neo-glass-genz` skill | Owner's request | Owner | Final |
| D-016 | 2026-12-26 | Design **Midnight Pop**: Midnight Punch (B) combined with Soft Pop (A). Dark app with punch tiles on Today/Steps/Alerts and gradient hero cards; light mode in Soft Pop colours. Skill `midnight-pop` | Owner: "go with Midnight Punch and first one as well, combine both". Claude read "first one" as A | Owner | Final (owner may adjust) |
| D-017 | 2026-12-26 | Backend like Labour-app: Express + MongoDB (Mongoose) on Render free tier, keep-awake cron, optional Upstash rate limit. New MongoDB cluster | Owner: reuse Labour-app's setup | Owner | Final |
| D-018 | 2026-12-26 | Login with Clerk, new Clerk application | Owner's choice; replaces the single-key idea | Owner | Final |
| D-019 | 2026-12-26 | Installed plugins superpowers, expo, unslop (project scope); superpowers telemetry turned off in `.claude/settings.json` | Owner approved | Owner | Final |
| D-020 | 2026-12-26 | Linked 8 skills from awesome-react-native-skills into `~/.claude/skills` (junctions): core, expo, native-modules, performance, testing, e2e-testing, security, github-actions | Owner approved; the rest (i18n, brownfield, upgrading, reusables, ecosystem, github) not needed now | Owner | Final |
| D-021 | 2026-12-26 | Clerk dev instance: sign-in by email code or Google only; password and phone turned off (`clerk config patch`, previewed with dry run) | Owner: use whichever is free. The instance required a 15-character password and a phone number, which made sign-up fiddly | Owner (free options), Claude (settings) | Final |
| D-022 | 2026-12-26 | Expo app created by `clerk init --starter --framework expo` in `mobile/`: Expo SDK 58, React Native 0.88, `@clerk/expo` 4.18. Needs Node 22.13+ (owner switched to Node 22.24 with nvm) | Owner chose to create the app now | Owner | Final |
| D-023 | 2026-12-26 | Clerk CLI telemetry turned off on this PC (`clerk telemetry disable`) | Privacy; it sent app and workspace IDs | Claude | Final (reversible with `clerk telemetry enable`) |
| D-024 | 2026-12-26 | Cycle 1 approved as planned (`dev-cycles/cycle-01-band-link-proof.md`) | Owner | Owner | Final |
| D-025 | 2026-12-26 | Band protocol logic in TypeScript (tested with Jest on Windows); the Swift module only scans, connects and moves bytes | Faster to test and fix; background pieces may move to Swift later | Owner (Claude recommended) | Final |
| D-026 | 2026-12-26 | Test the band from the PC first with a Python `bleak` script (`tools/fit3-pc/`) | Answers the health-data question before any iPhone build | Owner | Final |
| D-027 | 2026-12-26 | iOS bundle ID `com.tonystark5683.mytracker` | Owner | Owner | Final |
| D-028 | 2026-12-26 | Native module `Fit3Ble` written by hand from Expo's SDK 58 module template (`create-expo-module` hung on Windows at "Creating the module from template files") | Same layout the tool would produce | Claude | Final |
| D-029 | 2026-12-26 | Clerk config plugin with `appleSignIn: false` | Clerk's plugin adds a Sign in with Apple entitlement by default; a free Apple ID can't sign it, and we don't use Apple sign-in | Claude | Final |
| D-030 | 2026-12-26 | GitHub Actions builds an unsigned **Debug development build** (dev client); JavaScript loads from `npx expo start` on the PC | Install once with Sideloadly; JS changes don't need a reinstall. Only native changes need a new build | Claude (within approved plan) | Final |
| D-031 | 2026-12-26 | `learning.html` stays local (gitignored) | Public repo; the journal holds all the owner's prompts | Owner (Claude recommended) | Final |
| D-032 | 2026-12-26 | Cycle 1 lands on `main` by direct merge and push, no pull request | Owner: "direct push also works" | Owner | Final |
| D-033 | 2026-12-26 | Fix the 6 code-review findings (BUG-004) before merging; new build + iPhone re-test first | `main` gets only iPhone-tested code | Owner (Claude recommended) | Final |
| D-034 | 2026-12-26 | Keep the band name "Galaxy Fit3 (F7B1)" and the step-test details in the docs; no history rewrite | Security review rated it low: the band broadcasts that name anyway | Owner | Final |
| D-035 | 2026-12-26 | Cycle 2 = Health data + Today screen (decode more band data, keep it on the phone, real Today screen in Midnight Pop) | Builds directly on Cycle 1's proven link | Owner (Claude recommended) | Final |
| D-036 | 2026-12-26 | Cycle 2 storage on the phone: `expo-sqlite` | Months of records, queries by day, no duplicates; same tables can sync to MongoDB later | Owner (Claude recommended) | Final |
| D-037 | 2026-12-26 | Cycle 2 decodes all known health data: steps (+distance, calories), heart rate, sleep with stages, stress, SpO2 | Layouts known from Fit3-App; small decoders, each tested | Owner (Claude recommended) | Final |
| D-038 | 2026-12-26 | Today's activity rings drawn with `react-native-svg` (+ Reanimated) | Matches the approved design; goes in the same native build as expo-sqlite | Owner (Claude recommended) | Final |
| D-039 | 2026-12-26 | Sync when the app opens (band ready) and on pull-to-refresh on Today; background sync later | Simple and battery-friendly | Owner (Claude recommended) | Final |
| D-040 | 2026-12-26 | Installed Anthropic's `frontend-design` skill (global, `~/.claude/skills/frontend-design`) and redesigned `learning.html` with it in Midnight Pop (charts, search, interactive parts). Never delete existing journal text; add and mark new items. First version kept as `learning-v1-backup.html` (gitignored) | The first journal looked plain; frontend-design is the most-used design skill in 2026 and comes from Anthropic's official repo (rated safe by the installer's scans) | Owner (Claude recommended) | Final |
| D-041 | 2026-12-26 | GitHub build runs on `macos-26-intel` (same macOS 26 and Xcode 26.6) | The arm64 `macos-26` queue gave up twice with no free Mac; `macos-15` has no Xcode 26.4+ (Expo SDK 58 needs it) | Owner (Claude recommended) | Final |
| D-042 | 2026-12-26 | One combined native build: Cycle 1 fixes + Cycle 2's `expo-sqlite` and `react-native-svg`, from `feature/health-today`; one Sideloadly reinstall | Owner prefers one reinstall over separate builds | Owner (Claude recommended separate builds) | Final |
