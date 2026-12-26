# Cycle 06: Backend, MongoDB sync and the iPad

Dates: planned from 2026-12-27
Branch: `feature/backend-ipad`
Status: **Approved 2026-12-27** (D-071 iPad viewer mode, D-072 Render + keep-awake + Clerk auth, D-073 upload after save/on open, D-074 cluster db `mytracker`)

## Goal

The iPhone uploads its health history to our own server and MongoDB, and the iPad shows the same history.

## Starting point

- Phone: all health data in expo-sqlite (steps, vitals, sleep episodes and stages), keyed so resends replace rows.
- Labour-app backend (reused shape): Node + Express + Mongoose, `src/{config,controllers,models,routes,middleware}`, Render hosting, a cron that pings `/api/health` every 14 min so Render's free tier stays awake. **Not reused:** it trusts a `userId` in the URL with no auth; ours checks the Clerk session token on every request.
- MongoDB: the owner's new cluster; its URL is in the root `.env` (moves to `backend/.env`, never committed). Clerk secret key also moves to `backend/.env` and Render's environment.
- Clerk: dev instance, sign-ups restricted (D-061).

## How it works (draft)

- `backend/` in this repo: Express + Mongoose + `@clerk/express` (verifies the session token; the user id comes from the token, never the URL).
- Collections keyed like the phone: steps `(user, startMs)`, vitals `(user, type, startMs)`, sleep episodes `(user, id)`, stages `(user, sleepId, startMs, endMs)`. Upserts, so uploading twice is harmless.
- `POST /api/sync` (batch upload), `GET /api/summary/:day`, `GET /api/range?...` for the iPad views; `/api/health` for the keep-awake ping.
- Phone: an `uploaded` marker per row (store v5); after each saved batch and on app open, upload what's new when online.
- iPad (D-071): same app; on an iPad it downloads records from the server (`GET /api/records?since=`) into its own expo-sqlite, so the screens are unchanged; layout widened for the big screen.

## Plan (approved by owner on 2026-12-27)

| # | Task | Test |
|---|---|---|
| 1 | Backend skeleton: Express, Mongo connection, Clerk auth middleware, health route | Jest + supertest with an in-memory MongoDB |
| 2 | Sync endpoint (idempotent upserts) + read endpoints | same; "same batch twice = no duplicates" |
| 3 | Deploy to Render; env vars; keep-awake cron | `/api/health` live; owner checks Render dashboard |
| 4 | Phone: uploaded markers, upload after save / on open, retry when offline | Jest on real SQL; airplane-mode check |
| 5 | iPad: download records into the local store; wider layout | owner's iPad shows the same totals as the iPhone |
| 6 | Reviews (code + security: auth, data exposure), docs, learning.html, merge | |

## Log

- 2026-12-27: Plan approved (D-071..D-074). Secrets moved into `backend/.env` (names only shown; MONGODB_URI, CLERK_SECRET_KEY, CLERK_PUBLISHABLE_KEY, MONGODB_DB, PORT, CLERK_TELEMETRY_DISABLED). Old copies still in root `.env` and `mobile/.env.local` (remove after go-live, ask the owner).
- 2026-12-27: Tasks 1–2: `backend/` Express + Mongoose + `@clerk/express`; `POST /api/sync` (validated, idempotent upserts per user), `GET /api/records?since=`, public `/api/health`; 8 tests (Vitest + Supertest + in-memory MongoDB): idempotent, users isolated, body can't choose the user, bad input rejected. Smoke test against the real cluster OK. npm audit: 0.
- 2026-12-27: Task 3: owner created the Render web service **https://mytracker-wshu.onrender.com** (root `backend`, free, env vars from backend/.env). Checked: `/api/health` 200 in 0.3 s; `/api/records` and `/api/sync` without a token → 401.
- 2026-12-27: Task 4: store v5 (`uploaded` marker, named-column inserts), `src/sync/sync.ts` (`uploadPending`, `downloadNew`), `ServerSyncProvider` (iPhone: upload 5 s after saves + on open; iPad: download on open/pull/Sync now), Settings "Cloud backup" card, Today pull-to-refresh syncs. 108 mobile tests, tsc, lint, iOS bundle pass. JS only.
- 2026-12-27: **iPhone upload verified** (dev build + dev server): Settings → Cloud backup → Sync now → Waiting 0. Server side (counts only): 1 user, 51 step records, 53 vitals, 0 sleep (no night yet). First load after `--clear` took 65 s and timed out once ("Could not connect"); Reload fixed it. Sideloadly once stuck at 94 % (resolved by the owner).
- 2026-12-27: Reviews. `/code-review`: 8 + 1 findings (BUG-008), all fixed: per-collection cursor with (time, id) + 60 s overlap, skip invalid records, required fields, stable sync callbacks, crash-safe v5 migration, full-row upload marking, keep-awake on API_URL alone, rate limit 120/min per user. `/security-review`: no vulnerabilities (only valid unexpired Clerk session tokens get a user; users isolated; operator objects stripped; `since`/cursor validated; no stack traces; no secrets committed). Its note applied: error logs no longer print failed records. Notes for the owner: Clerk is a dev instance (move to production later); Atlas network access is open to any IP (Render free has no fixed IP) so use a DB user limited to `mytracker`. Backend 11 tests, app 109 tests.

