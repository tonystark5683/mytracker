# Golden rules

Every change follows these. If a rule gets in the way, ask the owner; don't quietly skip it.

## 1. Ask, don't assume

- The owner confirms every decision. When something is unclear, ask with 2–4 options, mark your recommendation, and wait.
- Record the answer in [../planning/decisions.md](../planning/decisions.md) with the date.

## 2. Plan before code

- New feature: copy [../features/_TEMPLATE.md](../features/_TEMPLATE.md), fill the plan, get it approved, then build.
- Each block of work is a dev cycle: copy [../dev-cycles/_TEMPLATE.md](../dev-cycles/_TEMPLATE.md).
- One feature per branch. Branch names: `feature/<name>`, `fix/<bug-id>`.

## 3. Don't break existing features

- Before changing a file, read the feature doc that lists it under "Files".
- Run the test suite and the feature's regression checklist before and after.
- Change the protocol codec only with a test that fails first and passes after.
- Keep changes small. Don't refactor unrelated code in the same change.

## 4. Docs change with the code

In the same change, update whichever of these apply:

- the feature doc and screen doc,
- [../progress/progress.md](../progress/progress.md),
- [../planning/decisions.md](../planning/decisions.md) for any new decision,
- [../bugs/bug-log.md](../bugs/bug-log.md) for any bug found or fixed.

## 5. Test the way the app really runs

- Unit tests: protocol framing, encoders and decoders, data conversion. Use the captured byte vectors from the research docs.
- Device checks: a feature is "done" only after it works on the real iPhone XR with the real band. Write down what you saw in the dev cycle file.
- Keep a protocol log screen in the app, and attach its output to bug reports.

## 6. Secrets and privacy

- Secrets (MongoDB URI, API keys) go only in `.env` files, which are gitignored. Never paste them in chat, code, docs or commits.
- The repo is **public**. Assume everyone can read every committed file.
- Health data goes only to the phone and our own MongoDB. No analytics or third-party trackers.
- Don't commit captured band traffic (the `captures/` folder): it holds personal health data.

## 7. Design and accessibility

- Follow the approved design (`design/e-midnight-pop.html`) and the `midnight-pop` skill.
- Touch targets at least 44×44 pt. Text at least 13 pt.
- Every animation is turned off by iOS Reduce Motion.
- Charts: colour is never the only cue. Use labels, and tooltips on press.

## 8. Code style

- TypeScript strict mode. No `any` in protocol code.
- Protocol code has no React imports, so it can be tested on its own.
- Name things after what the band calls them (service ids, message ids), with a link to the protocol doc.

## 9. Licences

- Code from GPL projects (Fit3-App, Fit3Bridge) is fine to use for personal use. Note the source in a comment.
- FitBridge is proprietary. The owner accepted the risk of using it for personal use (decision D-007). Prefer the GPL sources where they cover the same thing.
- Don't publish the app to the App Store or distribute it while it contains GPL or proprietary code.

## 10. Battery and stability (D-048)

- **No polling.** Let the band push data. Scan only when the user asks, and stop scanning after 30 s or on connect. One pending connect request, no retry loops.
- **Sync only when useful:** app open, pull-to-refresh, later a background schedule that is measured first.
- **Nothing in the background without a reason.** Before adding background work, measure its battery cost (iPhone Settings → Battery, a full day) and write the result in the cycle file.
- **Never crash on outside data.** Bytes from the band, values from the database and text the user types are checked before use. Decode inside try/catch; reject unknown layouts instead of guessing.
- **Screens recover from errors.** Every route group has an error boundary that records the error in the on-phone crash log and offers "Try again".
- **No data loss.** Ack the band only after the save succeeds; write in transactions.
- **Keep the UI thread free.** Animations run on Reanimated's UI thread and stop under Reduce Motion. Don't update screen state for things nobody is looking at (the protocol log updates only while the Band tab is open).
- **Clean up.** Every listener, timer and subscription is removed when its screen or provider goes away.

