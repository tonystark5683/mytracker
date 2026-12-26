# Screen: Sign in

Status: Working on iPhone XR in Expo Go (2026-12-26)
Route: `mobile/src/app/(auth)/sign-in.tsx` → `/sign-in`
Features: [auth](../features/auth.md)
Design: Midnight Pop (`midnight-pop` skill). Not in the HTML preview; follows its rules.

## Layout

Top to bottom: Pop hero (gradient) with "MyTracker" and "Your Galaxy Fit3, on your iPhone."; then either

- **Email step:** email field (calm), punch button "Send me a code", "or" divider, calm button "Continue with Google"; or
- **Code step:** "Check your email", 6-digit code field, punch button "Sign in" / "Create my account", links "Send a new code" and "Use a different email".

Status or error message below, then the hidden `clerk-captcha` mount point.

## States

- Sending or verifying: punch button shows a spinner and is disabled.
- Google: button says "Opening Google…" while the browser is open.
- Errors: Clerk's message shown under the form (for example, wrong code).

## Animation

| Element | Animation | Reduce Motion |
|---|---|---|
| Punch button | Presses into its shadow (spring) + light haptic | Jumps without spring |
| Google button | Scales to 0.97 on press | Same |

## Accessibility

- Email field labelled; code field labelled "6-digit code"; iOS offers the code from Mail (one-time code).
- Buttons have roles and busy/disabled states; messages are announced (live region).

## History

| Date | Change |
|---|---|
| 2026-12-26 | Built |
