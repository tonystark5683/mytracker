# Feature: Sign-in (Clerk)

Status: Working on iPhone XR (Expo Go), 2026-12-26. Remaining device checks listed below
Requirements: login for iPhone + iPad (D-018)
Screens: [sign-in](../screens/sign-in.md), signed-in placeholder home

## What it does

One screen signs you in, or creates your account if the email is new. Two ways: a 6-digit code sent to your email (no password), or Google. The session is saved on the device, so you stay signed in after closing the app. Signed-out users always land on sign-in; signed-in users never see it.

## How it works

- Clerk application `tracker-fit-band` (`app_3O0WAmTEV7Yp2qU7tSaeLVzEQSg`), development instance only. Linked to this repo by the Clerk CLI (`clerk doctor` passes).
- Instance settings (changed 2026-12-26 with `clerk config patch`, D-021): email code sign-in on; Google on (Clerk's shared dev credentials); password off; phone off.
- App: `@clerk/expo` 4.18.11, custom flow (works in Expo Go), current method API:
  - Email: `signIn.emailCode.sendCode({ emailAddress })`. If Clerk answers `form_identifier_not_found`, it's a new email: `signUp.create({ emailAddress })` + `signUp.verifications.sendEmailCode()`. Verify with `signIn.emailCode.verifyCode` or `signUp.verifications.verifyEmailCode`, then `finalize({ navigate })`.
  - Google: `useSSO().startSSOFlow({ strategy: 'oauth_google' })`, then `setActive({ session })`. Closing the browser is not an error.
- Session stored with `tokenCache` from `@clerk/expo/token-cache` (Keychain).
- Route guards: `(auth)/_layout.tsx` sends signed-in users to `/`; `(home)/_layout.tsx` sends signed-out users to `/sign-in`. Both wait for `isLoaded`.
- Keys: `mobile/.env.local` (gitignored, never read by Claude). Only `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` reaches the app. The file also holds `CLERK_SECRET_KEY`, which must move to `backend/.env` when the backend exists.

## Files

| File | Role |
|---|---|
| `mobile/src/app/_layout.tsx` | `ClerkProvider`, Geist fonts, root stack |
| `mobile/src/app/(auth)/_layout.tsx` | Guard for public screens |
| `mobile/src/app/(auth)/sign-in.tsx` | Combined email-code / Google sign-in |
| `mobile/src/app/(home)/_layout.tsx` | Guard for signed-in area, tab bar |
| `mobile/src/app/(home)/index.tsx` | Placeholder home with sign-out |
| `mobile/src/components/ui/punch-button.tsx` | Midnight Pop punch button |
| `mobile/src/components/ui/pop-hero.tsx` | Midnight Pop gradient card |
| `mobile/src/theme/midnight-pop.ts` | Design tokens |
| `mobile/app.json` | Name MyTracker, scheme `mytracker` (SSO return link) |

## Tests

- `npx tsc --noEmit`: passes. `npx expo lint`: passes. `clerk doctor`: passes.
- Device checks (iPhone XR, Expo Go):
  - [x] New email: code arrives, account created, lands on home (owner, 2026-12-26)
  - [ ] Sign out, then sign in again with the same email
  - [ ] Wrong code shows an error, "Send a new code" works
  - [ ] Google sign-in opens the browser and comes back signed in
  - [ ] Close the app fully, reopen: still signed in

## Regression checklist

- Sign-in screen never flashes at startup for a signed-in user.
- No legacy Clerk API (`prepareFirstFactor`, `setActive` outside SSO).
- No secrets in the app bundle: only `EXPO_PUBLIC_*` variables.

## Limits and known issues

- Development instance only; production needs a domain later.
- Expo Go shows the Expo name and icon; the real app name appears in our own build.
- MFA or other session tasks are not supported; the screen shows a message if Clerk asks for them.

## History

| Date | Change | Cycle |
|---|---|---|
| 2026-12-26 | Built with Clerk's Expo setup; Midnight Pop styling | 0 |
| 2026-12-26 | Fixed BUG-001 (missing expo-secure-store); owner signed in on iPhone XR | 0 |
