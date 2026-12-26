# MyTracker

A personal iPhone app that connects to a Samsung Galaxy Fit3 band (SM-R390) without Samsung's Android-only app. It reads health data from the band, sends phone alerts to it, changes band settings, and saves history to MongoDB. One user, an iPhone XR on iOS 18.7.12, plus an iPad for viewing.

## After /compact or a new session

Read `.claude/progress/progress.md` in full (start at "Resume here"), then the current dev-cycle file it names, before replying. Don't ask the owner to repeat what's written there.

## Read before you change anything

1. [.claude/README.md](.claude/README.md): what every doc in `.claude/` is for.
2. [.claude/context/golden-rules.md](.claude/context/golden-rules.md): rules every change follows.
3. [.claude/progress/progress.md](.claude/progress/progress.md): where the project is right now.
4. The feature doc in `.claude/features/` and screen doc in `.claude/screens/` for whatever you touch.
5. For any UI work, the `midnight-pop` skill (our design system) and `design/e-midnight-pop.html`.

## Hard rules (details in golden-rules.md)

- **Ask before you assume.** The owner wants to confirm every decision. Ask with options and a recommendation, then wait.
- **Plan, get approval, then build.** No feature code before its feature doc is approved.
- **Don't break what works.** Run the tests and the feature's regression checklist before saying done.
- **Docs change with the code.** Update the feature or screen doc, progress, decisions and bug log in the same change.
- **No secrets in git or chat.** Secrets live in `.env` files, which are gitignored. A hook blocks committing them.
- **Protocol bytes need tests.** Every encoder and decoder for the band is unit-tested against captured byte vectors.
- **Verify on the real band and iPhone** before marking a feature done, and write down what you saw.
- **Keep `learning.html` updated** (owner's learning journal): add new decisions with pros/cons, lessons, problems and fixes, and every owner prompt, at least at the end of each cycle and before a compact.

## Stack (decided 2026-12-26, see planning/decisions.md)

- iPhone app: Expo + React Native + TypeScript, Expo Router, Reanimated, with a small Swift Expo module for Bluetooth.
- Backend: Node + Express + MongoDB (Mongoose) on Render, like the owner's Labour-app, with a new cluster and new credentials.
- Login: Clerk (`@clerk/expo` 4.18 in the app, Clerk verification on the backend), application `tracker-fit-band`. Email code or Google.
- Build: GitHub Actions macOS runner builds an unsigned IPA. Sideloadly on Windows installs it with a free Apple ID (re-sign every 7 days).

## Commands

Node 22.13 or newer is required (`node -v`; switch with `nvm use 22.24.0`). Run these in `mobile/`:

```bash
npx expo start --lan       # dev server; open exp://<PC-IP>:8081 in Expo Go on the iPhone
npx tsc --noEmit           # typecheck
npx expo lint              # lint
npm test                   # Jest unit tests (band protocol in src/band/protocol)
npx expo install <pkg>     # add packages (never npm install directly)
npx -y clerk@latest doctor # check the Clerk setup
```

`mobile/AGENTS.md` has Expo's rules for this SDK (fetch versioned docs; don't trust memory).
