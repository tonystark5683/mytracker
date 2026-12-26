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
