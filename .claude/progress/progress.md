# Progress

Updated: 2026-12-26

## Now

- **Cycle 0** (research and setup), almost done.
- Design chosen: **Midnight Pop** (`design/e-midnight-pop.html`, skill `midnight-pop`).
- Setup committed and pushed to GitHub.
- **Mobile app created** (`mobile/`, Expo SDK 58) with Clerk sign-in (email code or Google) in Midnight Pop style. Sign-in **works on the owner's iPhone XR** (Expo Go, 2026-12-26).
- No app code yet.

## Done

- 2026-12-26: Researched iPhone options for the Fit3; owner chose to build a free app ([research/01](../research/01-fit3-on-iphone-options.md)).
- 2026-12-26: Collected the band's Bluetooth protocol from 5 open projects ([research/02](../research/02-fit3-ble-protocol.md)).
- 2026-12-26: Checked licences of reference projects ([research/03](../research/03-open-source-references.md)).
- 2026-12-26: Researched Claude Code skills; installed `ui-ux-pro-max` ([research/04](../research/04-claude-code-skills.md)).
- 2026-12-26: Researched free Apple ID installation ([research/05](../research/05-install-with-free-apple-id.md)).
- 2026-12-26: Owner answered stack, install, features, backend questions (decisions D-001 to D-011).
- 2026-12-26: Created git repo locally, remote `tonystark5683/mytracker`. Nothing committed or pushed yet.
- 2026-12-26: Wrote the design preview (7 screens) and these docs. Added hooks for secrets and session context.
- 2026-12-26: Owner found v1 generic. Researched Gen Z styles ([research/06](../research/06-genz-design-styles.md)), wrote our `neo-glass-genz` skill, made design v2. Installed `react-native-design`; cloned `awesome-react-native-skills`.
- 2026-12-26: Built designs A (Soft Pop), B (Midnight Punch) and D (Y2K Chrome) with shared `design/shared/` code, plus comparison page `design/index.html`. v2 is now design C.
- 2026-12-26: Owner chose B + A combined: built **Midnight Pop** (`design/e-midnight-pop.html`) with dark and light modes; wrote `midnight-pop` skill; archived Neo-Glass skill.
- 2026-12-26: Installed superpowers, expo, unslop plugins; linked 8 React Native skills; decided Render + MongoDB + Clerk like Labour-app (D-016 to D-020).
- 2026-12-26: Owner created a MongoDB cluster (URL in root `.env`, gitignored) and a Clerk app `tracker-fit-band`. Installed the Clerk plugin; created `mobile/` with `clerk init`; set Clerk to email code + Google (D-021, D-022); built sign-in screen, route guards and placeholder home. Typecheck, lint and `clerk doctor` pass.
- 2026-12-26: Expo now needs the same Expo account signed in on Expo Go and the PC (`npx expo login`). Fixed BUG-001 (missing expo-secure-store). Owner signed in successfully on the iPhone XR.

## Cycle 1 so far (branch `feature/band-link-proof`)

- Task 0 ✅ PC test: handshake, time, battery and **steps read from the real band** (110 steps, matches the band).
- Task 1 ✅ Protocol core in TypeScript with 41 passing tests.
- Next: tasks 2–4 (Swift Bluetooth module, native build config, GitHub Actions IPA build), then the iPhone test.

## Next

1. Optional: finish the sign-in device checklist (stay signed in after restart, Google) in `features/auth.md`.
2. Start Cycle 1: prove we can build, install and talk to the band ([planning/roadmap.md](../planning/roadmap.md)).

## Open questions for the owner

1. Small design tweaks to Midnight Pop, if any.
2. The root `.env` (MongoDB URL) moves to `backend/.env` when the backend is created; `CLERK_SECRET_KEY` moves from `mobile/.env.local` to `backend/.env` too.

## Blockers

None.

## Risks to watch

- Health data over Bluetooth is unproven on iPhone. Cycle 1 tests it first.
- iPhone stops background work when the app is force-quit.
- Free Apple ID: the app expires every 7 days.
