# Cycle 00: Research, planning and project setup

Dates: 2026-12-26 –
Branch: `main` (nothing committed yet)
Status: In progress

## Goal

Know what to build and how, with docs, rules and a design the owner has approved.

## Done when

- [x] Research written: options, protocol, licences, skills, installation
- [x] Owner answered stack, install, features and backend questions
- [x] `.claude/` docs, templates, hooks and commands in place
- [x] Design preview written
- [x] Owner chose the design: Midnight Pop (2026-12-26)
- [x] Open questions answered (Clerk, Render + MongoDB, plugins, skills)
- [x] Setup committed and pushed (owner asked 2026-12-26)

## Log

- 2026-12-26: Owner rejected the paid Fit3 Bridge; decided to build. Found 5 open projects that document the band's protocol.
- 2026-12-26: Owner chose Expo, free Apple ID, all four feature groups, MongoDB (new cluster). Confirmed iPhone XR on iOS 18.7.12, iPad for viewing, band reset OK, public repo.
- 2026-12-26: Found iPhone XR stops at iOS 18, so WhatsApp notifications (iOS 27 route) aren't possible. Updated requirements and design.
- 2026-12-26: Installed `ui-ux-pro-max` into `.claude/skills`. Validated chart colours with the dataviz checker (all checks pass on the dark surfaces).
- 2026-12-26: Wrote design preview with 7 screens; checked it in a headless browser.
- 2026-12-26: Owner wanted something less generic. Researched Gen Z styles, wrote `neo-glass-genz` skill, built design v2 (Neo-Glass), checked it in a headless browser and fixed layout gaps.
- 2026-12-26: Owner wanted 4 designs. Built A, B, D (shared CSS/JS in `design/shared/`) and `design/index.html`. Re-validated sleep colours per background: A light `#f2a600,#00b894,#f47230,#257de0` on white (pass, labels required); B `#d28e05,#00a888,#e76624,#338ced` on `#17181d` (pass); D `#00a888,#d28e05,#e24d8b,#9887ef` on `#0a0a0f` (pass). Fixed D's number font (Syne digits unreadable → Chakra Petch).

- 2026-12-26: Owner chose Midnight Punch + Soft Pop combined. Built `design/e-midnight-pop.html` (dark + light), `midnight-pop` skill. Installed plugins, linked RN skills, recorded Render/MongoDB/Clerk. Committed and pushed.
- 2026-12-26: Created `mobile/` with Clerk (Expo SDK 58), sign-in screen in Midnight Pop. BUG-001 fixed. Owner signed in on the iPhone XR via Expo Go.

## Test results

- Chart palette `#338ced, #e76624, #00a888, #d28e05` on `#13161b`: all validator checks pass. First three pass all-pairs on `#1c2027`.
- Hooks: see `context/skills-and-tools.md`; tested by piping sample input.
- Mobile: `npx tsc --noEmit` pass, `npx expo lint` pass, `npx expo export --platform ios` bundles with no secret key, `clerk doctor` pass, email sign-in verified on device.

## Follow-ups for next cycle

- Cycle 1 plan, once the design is approved.
